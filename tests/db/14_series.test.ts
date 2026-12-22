import { beforeEach, describe, expect, test } from 'vitest'
import type { PGlite } from '@electric-sql/pglite'
import { as, createDb, createProfissional, createSala, createUser } from './harness'

let db: PGlite
let admin: string
let secretaria: string
let sub: string
let loc: string
let outraSala: string
let prof: { id: string; clienteId: string }
let outro: { id: string; clienteId: string }

const q = async <T>(user: string | null, sql: string, params: unknown[] = []) =>
  (await as(db, user, (tx) => tx.query<T>(sql, params))).rows

type SerieRow = { sala_id: string; cliente_id: string | null; data_inicio?: string; data_fim?: string }

const inserirSerie = (user: string, s: SerieRow) =>
  q<{ id: string }>(
    user,
    `insert into series (sala_id, cliente_id, titulo, frequencia, data_inicio, data_fim, hora_inicio, hora_fim, criado_por)
     values ($1, $2, 'Sessão', 'semanal', $3, $4, '10:00', '11:00', $5) returning id`,
    [s.sala_id, s.cliente_id, s.data_inicio ?? '2030-03-05', s.data_fim ?? '2030-03-26', user],
  )

beforeEach(async () => {
  db = await createDb()
  admin = await createUser(db, { nome: 'Admin', role: 'admin' })
  secretaria = await createUser(db, { nome: 'Sec', role: 'secretaria' })
  sub = await createSala(db, 'Sub', { categoria: 'sublocatario' })
  loc = await createSala(db, 'Loc')
  outraSala = await createSala(db, 'Outra', { categoria: 'sublocatario' })
  prof = await createProfissional(db, { nome: 'Prof', salas: [sub, loc] })
  outro = await createProfissional(db, { nome: 'Outro', salas: [sub] })
})

describe('tabela series', () => {
  test('série acima de 12 meses é recusada (23514)', async () => {
    await expect(inserirSerie(admin, { sala_id: sub, cliente_id: null, data_fim: '2031-03-06' })).rejects.toMatchObject({
      code: '23514',
    })
  })

  test('reservas ganham serie_id e serie_ordem', async () => {
    const cols = await db.query<{ column_name: string }>(
      `select column_name from information_schema.columns where table_name = 'reservas' and column_name in ('serie_id','serie_ordem') order by 1`,
    )
    expect(cols.rows.map((r) => r.column_name)).toEqual(['serie_id', 'serie_ordem'])
  })
})

describe('RLS de series', () => {
  test('profissional cria série em sala liberada para o próprio cliente', async () => {
    await expect(inserirSerie(prof.id, { sala_id: sub, cliente_id: prof.clienteId })).resolves.toHaveLength(1)
  })

  test('profissional não cria série em sala não liberada', async () => {
    await expect(inserirSerie(prof.id, { sala_id: outraSala, cliente_id: prof.clienteId })).rejects.toMatchObject({ code: '42501' })
  })

  test('profissional não cria série para outro cliente', async () => {
    await expect(inserirSerie(prof.id, { sala_id: sub, cliente_id: outro.clienteId })).rejects.toMatchObject({ code: '42501' })
  })

  test('secretária cria em sala sublocatário e não em sala locatário', async () => {
    await expect(inserirSerie(secretaria, { sala_id: sub, cliente_id: prof.clienteId })).resolves.toHaveLength(1)
    await expect(inserirSerie(secretaria, { sala_id: loc, cliente_id: prof.clienteId })).rejects.toMatchObject({ code: '42501' })
  })

  test('profissional não enxerga série alheia sem reservas suas', async () => {
    await inserirSerie(admin, { sala_id: sub, cliente_id: outro.clienteId })
    expect(await q(prof.id, `select id from series`)).toHaveLength(0)
  })
})
