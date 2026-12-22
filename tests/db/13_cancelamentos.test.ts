import { beforeEach, describe, expect, test } from 'vitest'
import type { PGlite } from '@electric-sql/pglite'
import { as, createDb, createProfissional, createSala, createUser, insertReserva } from './harness'

let db: PGlite
let admin: string
let secretaria: string
let sub: string
let loc: string
let prof: { id: string; clienteId: string }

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

const q = async <T>(user: string | null, sql: string, params: unknown[] = []) =>
  (await as(db, user, (tx) => tx.query<T>(sql, params))).rows
const reservaDoProf = async (sala: string, min: number) => {
  const horario = await slot(min) // fora da transação: o PGlite atende uma consulta por vez
  return as(db, prof.id, (tx) => insertReserva(tx, { sala_id: sala, criado_por: prof.id, cliente_id: prof.clienteId, ...horario }))
}
const solicitar = async (reserva: string, motivo: string | null = 'imprevisto', user = prof.id) =>
  (await q<{ id: string }>(user, `select solicitar_cancelamento($1, $2) as id`, [reserva, motivo]))[0].id
const decidir = (user: string, pedido: string, aceitar: boolean, motivo: string | null = null) =>
  q(user, `select decidir_cancelamento($1, $2, $3)`, [pedido, aceitar, motivo])
const pedido = async (id: string) =>
  (await db.query<{ status: string; decidido_por: string | null; decidido_por_perfil: string | null; motivo_recusa: string | null; visto_pelo_solicitante: boolean }>(
    `select * from cancelamentos_solicitados where id = $1`,
    [id],
  )).rows[0]
const reserva = async (id: string) =>
  (await db.query<{ status: string; cancelado_por: string | null }>(`select status, cancelado_por from reservas where id = $1`, [id])).rows[0]

beforeEach(async () => {
  db = await createDb()
  // Expediente o dia todo, todos os dias: as reservas dependem da hora real do teste.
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

describe('regra das 24h', () => {
  test('profissional cancela direto com mais de 24h', async () => {
    const r = await reservaDoProf(sub, 48 * 60)
    await q(prof.id, `update reservas set status = 'cancelada' where id = $1`, [r])
    expect((await reserva(r)).status).toBe('cancelada')
  })

  test('com menos de 24h o cancelamento direto é recusado', async () => {
    const r = await reservaDoProf(sub, 120)
    await expect(q(prof.id, `update reservas set status = 'cancelada' where id = $1`, [r])).rejects.toMatchObject({
      message: 'CANCELAMENTO_REQUER_ACEITE',
    })
  })

  test('admin e secretária cancelam direto com menos de 24h', async () => {
    const r1 = await reservaDoProf(sub, 120)
    await q(secretaria, `update reservas set status = 'cancelada' where id = $1`, [r1])
    expect((await reserva(r1)).status).toBe('cancelada')
    const r2 = await reservaDoProf(loc, 180)
    await q(admin, `update reservas set status = 'cancelada' where id = $1`, [r2])
    expect((await reserva(r2)).status).toBe('cancelada')
  })
})

describe('pedido', () => {
  test('cria pedido pendente com motivo', async () => {
    const r = await reservaDoProf(sub, 120)
    const p = await solicitar(r)
    expect((await pedido(p)).status).toBe('pendente')
    expect((await reserva(r)).status).toBe('confirmada')
  })

  test('pedido duplicado é recusado', async () => {
    const r = await reservaDoProf(sub, 120)
    await solicitar(r)
    await expect(solicitar(r)).rejects.toMatchObject({ message: 'PEDIDO_JA_EXISTE' })
  })

  test('com mais de 24h deve cancelar direto', async () => {
    const r = await reservaDoProf(sub, 48 * 60)
    await expect(solicitar(r)).rejects.toMatchObject({ message: 'CANCELAMENTO_DIRETO' })
  })

  test('não pede cancelamento de reserva de outro cliente', async () => {
    const outro = await createProfissional(db, { nome: 'Outro', salas: [sub] })
    const r = await reservaDoProf(sub, 120)
    await expect(solicitar(r, null, outro.id)).rejects.toMatchObject({ code: '42501' })
  })

  test('profissional não remarca com pedido pendente', async () => {
    const r = await reservaDoProf(sub, 120)
    await solicitar(r)
    await expect(
      q(prof.id, `update reservas set fim = fim + interval '30 minutes' where id = $1`, [r]),
    ).rejects.toMatchObject({ message: 'CANCELAMENTO_PENDENTE' })
  })

  test('desistir encerra o pedido e a reserva segue', async () => {
    const r = await reservaDoProf(sub, 120)
    const p = await solicitar(r)
    await q(prof.id, `select desistir_cancelamento($1)`, [p])
    expect(await pedido(p)).toMatchObject({ status: 'desistido', decidido_por_perfil: 'profissional' })
    expect((await reserva(r)).status).toBe('confirmada')
  })
})

describe('decisão', () => {
  test('admin aceita: reserva cancelada por ele', async () => {
    const r = await reservaDoProf(loc, 120)
    const p = await solicitar(r)
    await decidir(admin, p, true)
    expect(await pedido(p)).toMatchObject({ status: 'aceito', decidido_por: admin, decidido_por_perfil: 'admin' })
    expect(await reserva(r)).toEqual({ status: 'cancelada', cancelado_por: admin })
  })

  test('secretária aceita em sala Sublocatário', async () => {
    const r = await reservaDoProf(sub, 120)
    const p = await solicitar(r)
    await decidir(secretaria, p, true)
    expect((await pedido(p)).status).toBe('aceito')
  })

  test('secretária não decide em sala Locatário', async () => {
    const r = await reservaDoProf(loc, 120)
    const p = await solicitar(r)
    await expect(decidir(secretaria, p, true)).rejects.toMatchObject({ code: '42501' })
  })

  test('profissional não decide', async () => {
    const r = await reservaDoProf(sub, 120)
    const p = await solicitar(r)
    await expect(decidir(prof.id, p, true)).rejects.toMatchObject({ code: '42501' })
  })

  test('recusa com motivo mantém a reserva', async () => {
    const r = await reservaDoProf(sub, 120)
    const p = await solicitar(r)
    await decidir(secretaria, p, false, 'aviso muito em cima')
    expect(await pedido(p)).toMatchObject({ status: 'recusado', decidido_por: secretaria, decidido_por_perfil: 'secretaria', motivo_recusa: 'aviso muito em cima' })
    expect((await reserva(r)).status).toBe('confirmada')
  })

  test('recusa sem motivo é bloqueada e o pedido continua pendente', async () => {
    const r = await reservaDoProf(sub, 120)
    const p = await solicitar(r)
    await expect(decidir(admin, p, false, null)).rejects.toMatchObject({ message: 'MOTIVO_RECUSA_OBRIGATORIO' })
    await expect(decidir(admin, p, false, '   ')).rejects.toMatchObject({ message: 'MOTIVO_RECUSA_OBRIGATORIO' })
    expect((await pedido(p)).status).toBe('pendente')
  })

  test('aceitar continua sem exigir motivo', async () => {
    const r = await reservaDoProf(sub, 120)
    const p = await solicitar(r)
    await decidir(admin, p, true)
    expect((await pedido(p)).status).toBe('aceito')
  })

  test('segunda decisão é recusada', async () => {
    const r = await reservaDoProf(sub, 120)
    const p = await solicitar(r)
    await decidir(secretaria, p, false, 'sem acordo')
    await expect(decidir(admin, p, true)).rejects.toMatchObject({ message: 'PEDIDO_ENCERRADO' })
  })

  test('não decide depois que a reserva começou', async () => {
    const r = await reservaDoProf(sub, 120)
    const p = await solicitar(r)
    await db.exec(`alter table reservas disable trigger reservas_validar`)
    await db.query(`update reservas set inicio = now() - interval '5 minutes' where id = $1`, [r])
    await db.exec(`alter table reservas enable trigger reservas_validar`)
    await expect(decidir(admin, p, true)).rejects.toMatchObject({ message: 'PEDIDO_ENCERRADO' })
  })

  test('cancelamento direto pelo admin fecha o pedido como aceito', async () => {
    const r = await reservaDoProf(sub, 120)
    const p = await solicitar(r)
    await q(admin, `update reservas set status = 'cancelada' where id = $1`, [r])
    expect(await pedido(p)).toMatchObject({ status: 'aceito', decidido_por: admin })
  })
})

describe('acesso aos pedidos', () => {
  test('cada perfil lê só o que pode', async () => {
    const pSub = await solicitar(await reservaDoProf(sub, 120))
    const pLoc = await solicitar(await reservaDoProf(loc, 180))
    const outro = await createProfissional(db, { nome: 'Outro', salas: [sub] })
    const ids = async (u: string) => (await q<{ id: string }>(u, `select id from cancelamentos_solicitados order by id`)).map((r) => r.id)
    expect((await ids(admin)).sort()).toEqual([pSub, pLoc].sort())
    expect(await ids(secretaria)).toEqual([pSub])
    expect((await ids(prof.id)).sort()).toEqual([pSub, pLoc].sort())
    expect(await ids(outro.id)).toEqual([])
  })

  test('ninguém escreve direto na tabela', async () => {
    const r = await reservaDoProf(sub, 120)
    const p = await solicitar(r)
    for (const u of [admin, prof.id]) {
      await expect(q(u, `update cancelamentos_solicitados set status = 'aceito' where id = $1`, [p])).rejects.toMatchObject({
        code: '42501',
      })
    }
    await expect(
      q(prof.id, `insert into cancelamentos_solicitados (reserva_id, cliente_id, solicitado_por) values ($1, $2, $3)`, [
        r,
        prof.clienteId,
        prof.id,
      ]),
    ).rejects.toMatchObject({ code: '42501' })
  })

  test('marcar como vistos só marca os decididos do próprio profissional', async () => {
    const pAceito = await solicitar(await reservaDoProf(sub, 120))
    const pPendente = await solicitar(await reservaDoProf(sub, 180))
    await decidir(admin, pAceito, true)
    await q(prof.id, `select marcar_cancelamentos_vistos()`)
    expect((await pedido(pAceito)).visto_pelo_solicitante).toBe(true)
    expect((await pedido(pPendente)).visto_pelo_solicitante).toBe(false)
  })
})
