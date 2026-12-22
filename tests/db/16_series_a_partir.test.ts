import { beforeEach, describe, expect, test } from 'vitest'
import type { PGlite } from '@electric-sql/pglite'
import { as, createDb, createProfissional, createSala, createUser, insertReserva } from './harness'

let db: PGlite
let admin: string
let secretaria: string
let sub: string
let loc: string
let prof: { id: string; clienteId: string }

const q = async <T>(user: string | null, sql: string, params: unknown[] = []) =>
  (await as(db, user, (tx) => tx.query<T>(sql, params))).rows

/** Início de reserva de 30 min daqui a ~`min` minutos, alinhado a 30 min e sem virar o dia (SP). */
async function slot(min: number): Promise<{ inicio: string; fim: string }> {
  const { rows } = await db.query<{ ini: string; fim: string }>(
    `with base as (
       select to_timestamp(ceil(extract(epoch from now() + make_interval(mins => $1)) / 1800) * 1800) as t
     ), ajuste as (
       select case when extract(hour from t at time zone 'America/Sao_Paulo') >= 23
                   then t + interval '1 hour' else t end as t from base
     )
     select t::text as ini, (t + interval '30 minutes')::text as fim from ajuste`,
    [min],
  )
  return { inicio: rows[0].ini, fim: rows[0].fim }
}

type Sessao = { inicio: string; fim: string }

/** Cria (como `user`) uma série e suas sessões semanais a partir de `primeira`, sem usar criar_serie. */
async function criarSerieManual(
  user: string,
  opts: { sala: string; cliente: string | null; primeira: Sessao; n?: number },
): Promise<{ serie: string; sessoes: string[] }> {
  const n = opts.n ?? 4
  return as(db, user, async (tx) => {
    const { rows } = await tx.query<{ id: string }>(
      `insert into series (sala_id, cliente_id, titulo, frequencia, data_inicio, data_fim, hora_inicio, hora_fim, criado_por)
       values ($1, $2, 'Sessão', 'semanal',
               ($3::timestamptz at time zone 'America/Sao_Paulo')::date,
               ($3::timestamptz at time zone 'America/Sao_Paulo')::date + $5::int * 7,
               ($3::timestamptz at time zone 'America/Sao_Paulo')::time,
               ($4::timestamptz at time zone 'America/Sao_Paulo')::time, $6)
       returning id`,
      [opts.sala, opts.cliente, opts.primeira.inicio, opts.primeira.fim, n - 1, user],
    )
    const serie = rows[0].id
    const sessoes: string[] = []
    for (let k = 0; k < n; k++) {
      const r = await tx.query<{ id: string }>(
        `insert into reservas (sala_id, criado_por, cliente_id, titulo, inicio, fim, serie_id, serie_ordem)
         values ($1, $2, $3, 'Sessão', $4::timestamptz + make_interval(days => $6 * 7),
                 $5::timestamptz + make_interval(days => $6 * 7), $7, $6 + 1)
         returning id`,
        [opts.sala, user, opts.cliente, opts.primeira.inicio, opts.primeira.fim, k, serie],
      )
      sessoes.push(r.rows[0].id)
    }
    return { serie, sessoes }
  })
}

// 2030-03-05 é terça; 10:00–11:00 em São Paulo (UTC-3).
const MARCO: Sessao = { inicio: '2030-03-05 10:00-03', fim: '2030-03-05 11:00-03' }

type ResCancelar = { canceladas: number; pedidos_criados: number; falhas: { data: string; motivo: string }[] }
type ResAlterar = { alteradas: number; falhas: { data: string; motivo: string }[] }

const cancelar = async (user: string, reserva: string, motivo: string | null = null) =>
  (await q<{ r: ResCancelar }>(user, `select cancelar_serie_a_partir($1, $2) as r`, [reserva, motivo]))[0].r

const alterar = async (
  user: string,
  reserva: string,
  o: { sala: string; titulo?: string; obs?: string | null; cliente: string | null; di: string; df: string },
) =>
  (
    await q<{ r: ResAlterar }>(user, `select alterar_serie_a_partir($1, $2, $3, $4, $5, $6::interval, $7::interval) as r`, [
      reserva,
      o.sala,
      o.titulo ?? 'Sessão',
      o.obs ?? null,
      o.cliente,
      o.di,
      o.df,
    ])
  )[0].r

const sessoesDa = async (serie: string) =>
  (
    await db.query<{ id: string; status: string; ini: string; titulo: string }>(
      `select id, status, titulo, to_char(inicio at time zone 'America/Sao_Paulo', 'YYYY-MM-DD HH24:MI') as ini
       from reservas where serie_id = $1 order by serie_ordem`,
      [serie],
    )
  ).rows

beforeEach(async () => {
  db = await createDb()
  // Expediente o dia todo, todos os dias: parte dos testes depende da hora real.
  await db.query(
    `insert into horarios_funcionamento (vigente_desde, horarios) values ('2021-01-01', $1)`,
    [JSON.stringify(Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [String(d), ['00:00', '23:30']])))],
  )
  admin = await createUser(db, { nome: 'Admin', role: 'admin' })
  secretaria = await createUser(db, { nome: 'Sec', role: 'secretaria' })
  sub = await createSala(db, 'Sub', { categoria: 'sublocatario' })
  loc = await createSala(db, 'Loc')
  prof = await createProfissional(db, { nome: 'Prof', salas: [sub, loc] })
})

describe('alterar_serie_a_partir', () => {
  test('mover a série inteira uma semana para frente não colide consigo mesma (Review Focus 2)', async () => {
    const { serie, sessoes } = await criarSerieManual(admin, { sala: sub, cliente: prof.clienteId, primeira: MARCO })
    const r = await alterar(admin, sessoes[0], { sala: sub, cliente: prof.clienteId, di: '7 days', df: '7 days' })
    expect(r).toEqual({ alteradas: 4, falhas: [] })
    expect((await sessoesDa(serie)).map((s) => s.ini)).toEqual([
      '2030-03-12 10:00',
      '2030-03-19 10:00',
      '2030-03-26 10:00',
      '2030-04-02 10:00',
    ])
  })

  test('mover uma semana para trás também anda todas', async () => {
    const { serie, sessoes } = await criarSerieManual(admin, { sala: sub, cliente: null, primeira: MARCO })
    const r = await alterar(admin, sessoes[0], { sala: sub, cliente: null, di: '-7 days', df: '-7 days' })
    expect(r).toEqual({ alteradas: 4, falhas: [] })
    expect((await sessoesDa(serie))[0].ini).toBe('2030-02-26 10:00')
  })

  test('sessão que esbarra num horário ocupado fica como estava e entra nas falhas', async () => {
    const { serie, sessoes } = await criarSerieManual(admin, { sala: sub, cliente: null, primeira: MARCO })
    await as(db, admin, (tx) =>
      insertReserva(tx, { sala_id: sub, criado_por: admin, inicio: '2030-03-19 11:00-03', fim: '2030-03-19 12:00-03' }),
    )
    const r = await alterar(admin, sessoes[0], { sala: sub, titulo: 'Nova', cliente: null, di: '1 hour', df: '1 hour' })
    expect(r).toEqual({ alteradas: 3, falhas: [{ data: '2030-03-19', motivo: 'ocupado' }] })
    const s = await sessoesDa(serie)
    expect(s.map((x) => x.ini)).toEqual(['2030-03-05 11:00', '2030-03-12 11:00', '2030-03-19 10:00', '2030-03-26 11:00'])
    expect(s.map((x) => x.titulo)).toEqual(['Nova', 'Nova', 'Sessão', 'Nova'])
    const serieRow = (
      await db.query<{ hora_inicio: string; hora_fim: string; titulo: string }>(
        `select hora_inicio::text, hora_fim::text, titulo from series where id = $1`,
        [serie],
      )
    ).rows[0]
    expect(serieRow).toEqual({ hora_inicio: '11:00:00', hora_fim: '12:00:00', titulo: 'Nova' })
  })

  test('a partir da sessão 3 só altera 3 e 4, e fechamento vira falha "fechado"', async () => {
    const { serie, sessoes } = await criarSerieManual(admin, { sala: sub, cliente: null, primeira: MARCO })
    await db.query(`insert into fechamentos (data, motivo) values ('2030-03-27', 'feriado')`)
    const r = await alterar(admin, sessoes[2], { sala: sub, cliente: null, di: '1 day', df: '1 day' })
    // A data da falha é a da sessão, que continua onde estava.
    expect(r).toEqual({ alteradas: 1, falhas: [{ data: '2030-03-26', motivo: 'fechado' }] })
    expect((await sessoesDa(serie)).map((s) => s.ini)).toEqual([
      '2030-03-05 10:00',
      '2030-03-12 10:00',
      '2030-03-20 10:00',
      '2030-03-26 10:00',
    ])
  })

  test('profissional com pedido pendente: a sessão fica de fora como "pedido_pendente"', async () => {
    const primeira = await slot(120)
    const { sessoes } = await criarSerieManual(prof.id, { sala: sub, cliente: prof.clienteId, primeira })
    await q(prof.id, `select solicitar_cancelamento($1, 'x')`, [sessoes[0]])
    const r = await alterar(prof.id, sessoes[0], { sala: loc, cliente: prof.clienteId, di: '0', df: '0' })
    expect(r.alteradas).toBe(3)
    expect(r.falhas).toHaveLength(1)
    expect(r.falhas[0].motivo).toBe('pedido_pendente')
  })

  test('série criada pela secretária para o cliente do profissional: ele altera (Review Focus 4)', async () => {
    const { serie, sessoes } = await criarSerieManual(secretaria, { sala: sub, cliente: prof.clienteId, primeira: MARCO })
    const r = await alterar(prof.id, sessoes[0], { sala: sub, cliente: prof.clienteId, titulo: 'Paciente', di: '1 hour', df: '1 hour' })
    expect(r).toEqual({ alteradas: 4, falhas: [] })
    expect((await sessoesDa(serie)).every((s) => s.ini.endsWith('11:00') && s.titulo === 'Paciente')).toBe(true)
    const c = await cancelar(prof.id, sessoes[1])
    expect(c).toEqual({ canceladas: 3, pedidos_criados: 0, falhas: [] })
  })

  test('sessões que o usuário não enxerga não entram em nenhuma contagem', async () => {
    const outro = await createProfissional(db, { nome: 'Outro', salas: [sub] })
    const { sessoes } = await criarSerieManual(admin, { sala: sub, cliente: prof.clienteId, primeira: MARCO })
    await q(admin, `update reservas set cliente_id = $1 where id = $2`, [outro.clienteId, sessoes[3]])
    const r = await alterar(prof.id, sessoes[0], { sala: sub, cliente: prof.clienteId, di: '0', df: '30 minutes' })
    expect(r).toEqual({ alteradas: 3, falhas: [] })
  })

  test('reserva avulsa → NAO_E_SERIE', async () => {
    const avulsa = await as(db, admin, (tx) =>
      insertReserva(tx, { sala_id: sub, criado_por: admin, inicio: MARCO.inicio, fim: MARCO.fim }),
    )
    await expect(alterar(admin, avulsa, { sala: sub, cliente: null, di: '0', df: '0' })).rejects.toMatchObject({
      message: 'NAO_E_SERIE',
    })
  })
})

describe('cancelar_serie_a_partir', () => {
  test('admin cancela da sessão 2 em diante; a 1 continua confirmada', async () => {
    const { serie, sessoes } = await criarSerieManual(admin, { sala: sub, cliente: null, primeira: MARCO })
    const r = await cancelar(admin, sessoes[1])
    expect(r).toEqual({ canceladas: 3, pedidos_criados: 0, falhas: [] })
    expect((await sessoesDa(serie)).map((s) => s.status)).toEqual(['confirmada', 'cancelada', 'cancelada', 'cancelada'])
  })

  test('profissional a menos de 24h: a 1ª vira pedido e as outras são canceladas (Review Focus 3)', async () => {
    const primeira = await slot(120)
    const { serie, sessoes } = await criarSerieManual(prof.id, { sala: sub, cliente: prof.clienteId, primeira })
    const r = await cancelar(prof.id, sessoes[0], 'alta')
    expect(r).toEqual({ canceladas: 3, pedidos_criados: 1, falhas: [] })
    expect((await sessoesDa(serie)).map((s) => s.status)).toEqual(['confirmada', 'cancelada', 'cancelada', 'cancelada'])
    const pedidos = (
      await db.query<{ status: string; motivo: string }>(`select status, motivo from cancelamentos_solicitados where reserva_id = $1`, [
        sessoes[0],
      ])
    ).rows
    expect(pedidos).toEqual([{ status: 'pendente', motivo: 'alta' }])
  })

  test('pedido já existente vira falha "pedido_pendente"', async () => {
    const primeira = await slot(120)
    const { sessoes } = await criarSerieManual(prof.id, { sala: sub, cliente: prof.clienteId, primeira })
    await q(prof.id, `select solicitar_cancelamento($1, 'x')`, [sessoes[0]])
    const r = await cancelar(prof.id, sessoes[0], 'alta')
    expect(r.canceladas).toBe(3)
    expect(r.pedidos_criados).toBe(0)
    expect(r.falhas).toHaveLength(1)
    expect(r.falhas[0].motivo).toBe('pedido_pendente')
  })

  test('sessões já canceladas são ignoradas', async () => {
    const { sessoes } = await criarSerieManual(admin, { sala: sub, cliente: null, primeira: MARCO })
    await q(admin, `update reservas set status = 'cancelada' where id = $1`, [sessoes[2]])
    expect(await cancelar(admin, sessoes[0])).toEqual({ canceladas: 3, pedidos_criados: 0, falhas: [] })
  })

  test('reserva avulsa → NAO_E_SERIE', async () => {
    const avulsa = await as(db, admin, (tx) =>
      insertReserva(tx, { sala_id: sub, criado_por: admin, inicio: MARCO.inicio, fim: MARCO.fim }),
    )
    await expect(cancelar(admin, avulsa)).rejects.toMatchObject({ message: 'NAO_E_SERIE' })
  })
})
