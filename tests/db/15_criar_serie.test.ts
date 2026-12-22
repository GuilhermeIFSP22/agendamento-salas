import { beforeEach, describe, expect, test } from 'vitest'
import type { PGlite } from '@electric-sql/pglite'
import { as, createDb, createProfissional, createSala, createUser, insertReserva } from './harness'

let db: PGlite
let admin: string
let sub: string
let outraSala: string
let prof: { id: string; clienteId: string }
let outro: { id: string; clienteId: string }

type Resultado = {
  serie_id: string
  criadas: { data: string; reserva_id: string }[]
  puladas: { data: string; motivo: string }[]
}

type SerieArgs = {
  sala?: string
  cliente?: string | null
  frequencia?: string
  data_inicio?: string
  data_fim?: string
  hora_inicio?: string
  hora_fim?: string
}

const criar = async (user: string, a: SerieArgs = {}): Promise<Resultado> => {
  const { rows } = await as(db, user, (tx) =>
    tx.query<{ r: Resultado }>(
      `select criar_serie($1, $2, 'Sessão', 'obs', $3, $4, $5, $6, $7) as r`,
      [
        a.sala ?? sub,
        a.cliente === undefined ? null : a.cliente,
        a.frequencia ?? 'semanal',
        a.data_inicio ?? '2030-03-05',
        a.data_fim ?? '2030-03-26',
        a.hora_inicio ?? '10:00',
        a.hora_fim ?? '11:00',
      ],
    ),
  )
  return rows[0].r
}

const count = async (tabela: string) =>
  Number((await db.query<{ n: number }>(`select count(*)::int as n from ${tabela}`)).rows[0].n)

const abrirTodoDia = () =>
  db.query(`insert into horarios_funcionamento (vigente_desde, horarios) values ('2021-01-01', $1)`, [
    JSON.stringify(Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [String(d), ['00:00', '23:30']]))),
  ])

beforeEach(async () => {
  db = await createDb()
  admin = await createUser(db, { nome: 'Admin', role: 'admin' })
  sub = await createSala(db, 'Sub', { categoria: 'sublocatario' })
  outraSala = await createSala(db, 'Outra', { categoria: 'sublocatario' })
  prof = await createProfissional(db, { nome: 'Prof', salas: [sub] })
  outro = await createProfissional(db, { nome: 'Outro', salas: [sub] })
})

describe('criar_serie', () => {
  test('semanal cria uma reserva por semana com serie_id e serie_ordem', async () => {
    const r = await criar(admin)
    expect(r.criadas.map((c) => c.data)).toEqual(['2030-03-05', '2030-03-12', '2030-03-19', '2030-03-26'])
    expect(r.puladas).toEqual([])
    const { rows } = await db.query<{ serie_id: string; serie_ordem: number; ini: string; fim: string; titulo: string; observacoes: string }>(
      `select serie_id, serie_ordem, titulo, observacoes,
              to_char(inicio at time zone 'America/Sao_Paulo', 'YYYY-MM-DD HH24:MI') as ini,
              to_char(fim at time zone 'America/Sao_Paulo', 'HH24:MI') as fim
         from reservas order by inicio`,
    )
    expect(rows).toHaveLength(4)
    expect(rows.map((x) => x.serie_ordem)).toEqual([1, 2, 3, 4])
    expect(rows.every((x) => x.serie_id === r.serie_id)).toBe(true)
    expect(rows[0]).toMatchObject({ ini: '2030-03-05 10:00', fim: '11:00', titulo: 'Sessão', observacoes: 'obs' })
    expect(r.criadas.map((c) => c.reserva_id).sort()).toEqual(
      (await db.query<{ id: string }>(`select id from reservas`)).rows.map((x) => x.id).sort(),
    )
    const serie = (await db.query<{ criado_por: string; frequencia: string }>(`select * from series where id = $1`, [r.serie_id])).rows[0]
    expect(serie).toMatchObject({ criado_por: admin, frequencia: 'semanal' })
  })

  test('datas ocupadas ou fechadas são puladas e a ordem conta as puladas', async () => {
    await insertReserva(db, { sala_id: sub, criado_por: admin, inicio: '2030-03-12 10:30-03', fim: '2030-03-12 11:30-03' })
    await db.query(`insert into fechamentos (data, motivo) values ('2030-03-19', 'Feriado')`)
    const r = await criar(admin)
    expect(r.criadas.map((c) => c.data)).toEqual(['2030-03-05', '2030-03-26'])
    expect(r.puladas).toEqual([
      { data: '2030-03-12', motivo: 'ocupado' },
      { data: '2030-03-19', motivo: 'fechado' },
    ])
    const { rows } = await db.query<{ serie_ordem: number }>(`select serie_ordem from reservas where serie_id = $1 order by inicio`, [r.serie_id])
    expect(rows.map((x) => x.serie_ordem)).toEqual([1, 4])
  })

  test('quinzenal pula de 14 em 14 dias', async () => {
    const r = await criar(admin, { frequencia: 'quinzenal', data_fim: '2030-04-02' })
    expect(r.criadas.map((c) => c.data)).toEqual(['2030-03-05', '2030-03-19', '2030-04-02'])
  })

  test('mensal mantém o dia do mês e marca meses sem o dia como dia_inexistente', async () => {
    await abrirTodoDia()
    const r = await criar(admin, { frequencia: 'mensal', data_inicio: '2030-01-31', data_fim: '2030-04-30' })
    expect(r.criadas.map((c) => c.data)).toEqual(['2030-01-31', '2030-03-31'])
    expect(r.puladas).toEqual([
      { data: '2030-02-01', motivo: 'dia_inexistente' },
      { data: '2030-04-01', motivo: 'dia_inexistente' },
    ])
    const { rows } = await db.query<{ serie_ordem: number }>(`select serie_ordem from reservas order by inicio`)
    expect(rows.map((x) => x.serie_ordem)).toEqual([1, 3])
  })

  test('data fora do horário de funcionamento vira fora_do_horario', async () => {
    // A partir de 2030-03-10 as terças fecham.
    await db.query(`insert into horarios_funcionamento (vigente_desde, horarios) values ('2030-03-10', $1)`, [
      JSON.stringify({ '0': null, '1': ['08:00', '18:00'], '2': null, '3': ['08:00', '18:00'], '4': ['08:00', '18:00'], '5': ['08:00', '18:00'], '6': null }),
    ])
    const r = await criar(admin, { data_fim: '2030-03-12' })
    expect(r.criadas.map((c) => c.data)).toEqual(['2030-03-05'])
    expect(r.puladas).toEqual([{ data: '2030-03-12', motivo: 'fora_do_horario' }])
  })

  test('sem nenhuma sessão criada levanta SERIE_SEM_SESSOES com as puladas e não grava nada', async () => {
    const inativa = await createSala(db, 'Inativa', { categoria: 'sublocatario', ativa: false })
    const err = await criar(admin, { sala: inativa, data_fim: '2030-03-12' }).catch((e) => e)
    expect(err).toMatchObject({ message: 'SERIE_SEM_SESSOES', code: 'P0001' })
    expect(JSON.parse(err.detail)).toEqual([
      { data: '2030-03-05', motivo: 'sala_inativa' },
      { data: '2030-03-12', motivo: 'sala_inativa' },
    ])
    expect(await count('series')).toBe(0)
    expect(await count('reservas')).toBe(0)
  })

  test('profissional em sala não liberada: 42501 e nada gravado', async () => {
    await expect(criar(prof.id, { sala: outraSala, cliente: prof.clienteId })).rejects.toMatchObject({ code: '42501' })
    expect(await count('series')).toBe(0)
    expect(await count('reservas')).toBe(0)
  })

  test('profissional para outro cliente: 42501 e nada gravado', async () => {
    await expect(criar(prof.id, { cliente: outro.clienteId })).rejects.toMatchObject({ code: '42501' })
    expect(await count('series')).toBe(0)
    expect(await count('reservas')).toBe(0)
  })

  test('profissional cria a própria série em sala liberada', async () => {
    const r = await criar(prof.id, { cliente: prof.clienteId })
    expect(r.criadas).toHaveLength(4)
    const { rows } = await db.query<{ criado_por: string; cliente_id: string }>(`select criado_por, cliente_id from reservas`)
    expect(rows.every((x) => x.criado_por === prof.id && x.cliente_id === prof.clienteId)).toBe(true)
  })

  test('profissional começando hoje com o horário já encerrado: 1ª data pulada como passado', async () => {
    await abrirTodoDia()
    const { rows } = await db.query<{ dia: string; ini: string; fim: string; prox: string }>(
      `with f as (
         select date_trunc('hour', now() at time zone 'America/Sao_Paulo') as t
       ), g as (
         select case when t::time = '00:00' then t - interval '30 minutes' else t end as fim from f
       )
       select to_char(fim - interval '30 minutes', 'YYYY-MM-DD') as dia,
              to_char(fim - interval '30 minutes', 'HH24:MI') as ini,
              to_char(fim, 'HH24:MI') as fim,
              to_char(fim - interval '30 minutes' + interval '7 days', 'YYYY-MM-DD') as prox
         from g`,
    )
    const h = rows[0]
    const r = await criar(prof.id, {
      cliente: prof.clienteId,
      data_inicio: h.dia,
      data_fim: h.prox,
      hora_inicio: h.ini,
      hora_fim: h.fim,
    })
    expect(r.puladas).toEqual([{ data: h.dia, motivo: 'passado' }])
    expect(r.criadas.map((c) => c.data)).toEqual([h.prox])
  })

  test('cada sessão criada grava o valor por hora da sala', async () => {
    await db.query(`insert into salas_valor_hora (sala_id, valor) values ($1, 80)`, [sub])
    const r = await criar(admin)
    const { rows } = await db.query<{ reserva_id: string; valor_hora: string }>(
      `select reserva_id, valor_hora from reservas_valores where reserva_id = any($1::uuid[])`,
      [r.criadas.map((c) => c.reserva_id)],
    )
    expect(rows).toHaveLength(4)
    expect(rows.every((x) => Number(x.valor_hora) === 80)).toBe(true)
  })

  test('anon não executa criar_serie', async () => {
    await expect(
      db.transaction(async (tx) => {
        await tx.exec('set local role anon')
        return tx.query(`select criar_serie($1, null, 'x', null, 'semanal', '2030-03-05', '2030-03-26', '10:00', '11:00')`, [sub])
      }),
    ).rejects.toMatchObject({ code: '42501' })
  })

  test('é security invoker', async () => {
    const { rows } = await db.query<{ prosecdef: boolean }>(`select prosecdef from pg_proc where proname = 'criar_serie'`)
    expect(rows).toEqual([{ prosecdef: false }])
  })
})
