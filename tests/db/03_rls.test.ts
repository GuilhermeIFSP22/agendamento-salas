import { beforeEach, describe, expect, test } from 'vitest'
import type { PGlite } from '@electric-sql/pglite'
import { as, createDb, createSala, createUser, insertReserva } from './harness'

const D = '2030-03-05'
let db: PGlite
let admin: string
let a: string
let b: string
let sala: string
let reservaA: string

beforeEach(async () => {
  db = await createDb()
  admin = await createUser(db, { nome: 'Admin', role: 'admin' })
  a = await createUser(db, { nome: 'A' })
  b = await createUser(db, { nome: 'B' })
  sala = await createSala(db, 'Sala 1')
  reservaA = await as(db, a, (tx) =>
    insertReserva(tx, { sala_id: sala, criado_por: a, inicio: `${D} 10:00-03`, fim: `${D} 11:00-03` }),
  )
})

const affected = (r: { affectedRows?: number }) => r.affectedRows ?? 0

describe('RLS de reservas', () => {
  test('básico não altera reserva de outro usuário', async () => {
    const r = await as(db, b, (tx) => tx.query(`update reservas set titulo = 'X' where id = $1`, [reservaA]))
    expect(affected(r)).toBe(0)
  })

  test('admin altera reserva de outro usuário', async () => {
    const r = await as(db, admin, (tx) => tx.query(`update reservas set titulo = 'X' where id = $1`, [reservaA]))
    expect(affected(r)).toBe(1)
  })

  test('básico não cria reserva em nome de outro usuário', async () => {
    await expect(
      as(db, b, (tx) => insertReserva(tx, { sala_id: sala, criado_por: a, inicio: `${D} 12:00-03`, fim: `${D} 13:00-03` })),
    ).rejects.toMatchObject({ code: '42501' })
  })

  test('ninguém apaga reservas fisicamente', async () => {
    const rb = await as(db, a, (tx) => tx.query(`delete from reservas where id = $1`, [reservaA]))
    const ra = await as(db, admin, (tx) => tx.query(`delete from reservas where id = $1`, [reservaA]))
    expect(affected(rb) + affected(ra)).toBe(0)
  })

  test('todos os usuários ativos veem todas as reservas', async () => {
    const r = await as(db, b, (tx) => tx.query(`select id from reservas`))
    expect(r.rows).toHaveLength(1)
  })
})

describe('RLS de histórico, clientes e salas', () => {
  test('básico não lê histórico; admin lê', async () => {
    const rb = await as(db, a, (tx) => tx.query(`select id from reservas_historico`))
    const ra = await as(db, admin, (tx) => tx.query(`select id from reservas_historico`))
    expect(rb.rows).toHaveLength(0)
    expect(ra.rows.length).toBeGreaterThan(0)
  })

  test('básico cadastra cliente mas não edita', async () => {
    const ins = await as(db, a, (tx) =>
      tx.query<{ id: string }>(`insert into clientes (nome) values ('Cliente X') returning id`),
    )
    const up = await as(db, a, (tx) => tx.query(`update clientes set nome = 'Y' where id = $1`, [ins.rows[0].id]))
    expect(affected(up)).toBe(0)
  })

  test('básico não cria sala', async () => {
    await expect(as(db, a, (tx) => tx.query(`insert into salas (nome) values ('Nova')`))).rejects.toMatchObject({
      code: '42501',
    })
  })

  test('básico não altera horário de funcionamento', async () => {
    await expect(
      as(db, a, (tx) => tx.query(`insert into horarios_funcionamento (vigente_desde, horarios) values ('2031-01-01', '{}')`)),
    ).rejects.toMatchObject({ code: '42501' })
  })

  test('básico vê apenas o próprio perfil', async () => {
    const r = await as(db, a, (tx) => tx.query<{ id: string }>(`select id from profiles`))
    expect(r.rows.map((x) => x.id)).toEqual([a])
  })

  test('básico não promove a si mesmo a admin', async () => {
    const r = await as(db, a, (tx) => tx.query(`update profiles set role = 'admin' where id = $1`, [a]))
    expect(affected(r)).toBe(0)
  })
})

describe('usuário desativado', () => {
  test('perde leitura e escrita imediatamente', async () => {
    await db.query(`update profiles set ativo = false where id = $1`, [a])
    const r = await as(db, a, (tx) => tx.query(`select id from reservas`))
    expect(r.rows).toHaveLength(0)
    await expect(
      as(db, a, (tx) => insertReserva(tx, { sala_id: sala, criado_por: a, inicio: `${D} 14:00-03`, fim: `${D} 15:00-03` })),
    ).rejects.toMatchObject({ code: '42501' })
  })

  test('admin desativado perde privilégios de admin', async () => {
    await db.query(`update profiles set ativo = false where id = $1`, [admin])
    const r = await as(db, admin, (tx) => tx.query(`update reservas set titulo = 'X' where id = $1`, [reservaA]))
    expect(affected(r)).toBe(0)
  })
})

describe('visitante anônimo', () => {
  const comoAnon = (sql: string) =>
    db.transaction(async (tx) => {
      await tx.exec('set local role anon')
      return tx.query(sql)
    })

  test('não lê tabelas', async () => {
    await expect(comoAnon('select id from salas')).rejects.toMatchObject({ code: '42501' })
  })

  test('não executa funções do sistema', async () => {
    await expect(comoAnon(`select horario_vigente('2030-03-05')`)).rejects.toMatchObject({ code: '42501' })
    await expect(comoAnon(`select * from dashboard_kpis('2030-03-01', '2030-03-31')`)).rejects.toMatchObject({ code: '42501' })
  })
})
