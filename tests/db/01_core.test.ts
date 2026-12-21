import { beforeEach, describe, expect, test } from 'vitest'
import type { PGlite } from '@electric-sql/pglite'
import { createDb, createSala, createUser, insertReserva } from './harness'

// 2030-03-05 é uma terça-feira; horários em -03 (São Paulo).
const D = '2030-03-05'
let db: PGlite
let admin: string
let sala: string

beforeEach(async () => {
  db = await createDb()
  admin = await createUser(db, { nome: 'Admin', role: 'admin' })
  sala = await createSala(db, 'Sala 1')
})

describe('schema core', () => {
  test('trigger cria profile profissional ao cadastrar usuário', async () => {
    const ins = await db.query<{ id: string }>(
      `insert into auth.users (email, raw_user_meta_data) values ('x@t.local', '{"nome":"Fulano"}') returning id`,
    )
    const { rows } = await db.query('select role, nome from profiles where id = $1', [ins.rows[0].id])
    expect(rows[0]).toEqual({ role: 'profissional', nome: 'Fulano' })
  })

  test('recusa reserva sobreposta na mesma sala (23P01)', async () => {
    await insertReserva(db, { sala_id: sala, criado_por: admin, inicio: `${D} 10:00-03`, fim: `${D} 11:00-03` })
    await expect(
      insertReserva(db, { sala_id: sala, criado_por: admin, inicio: `${D} 10:30-03`, fim: `${D} 11:30-03` }),
    ).rejects.toMatchObject({ code: '23P01' })
  })

  test('permite reservas encostadas', async () => {
    await insertReserva(db, { sala_id: sala, criado_por: admin, inicio: `${D} 10:00-03`, fim: `${D} 11:00-03` })
    await expect(
      insertReserva(db, { sala_id: sala, criado_por: admin, inicio: `${D} 11:00-03`, fim: `${D} 12:00-03` }),
    ).resolves.toBeTypeOf('string')
  })

  test('reserva cancelada não bloqueia o horário', async () => {
    await insertReserva(db, {
      sala_id: sala,
      criado_por: admin,
      inicio: `${D} 10:00-03`,
      fim: `${D} 11:00-03`,
      status: 'cancelada',
    })
    await expect(
      insertReserva(db, { sala_id: sala, criado_por: admin, inicio: `${D} 10:00-03`, fim: `${D} 11:00-03` }),
    ).resolves.toBeTypeOf('string')
  })

  test('mesma faixa em salas diferentes é permitida', async () => {
    const sala2 = await createSala(db, 'Sala 2')
    await insertReserva(db, { sala_id: sala, criado_por: admin, inicio: `${D} 10:00-03`, fim: `${D} 11:00-03` })
    await expect(
      insertReserva(db, { sala_id: sala2, criado_por: admin, inicio: `${D} 10:00-03`, fim: `${D} 11:00-03` }),
    ).resolves.toBeTypeOf('string')
  })

  test('recusa fim igual ao início (23514)', async () => {
    await expect(
      insertReserva(db, { sala_id: sala, criado_por: admin, inicio: `${D} 10:00-03`, fim: `${D} 10:00-03` }),
    ).rejects.toMatchObject({ code: '23514' })
  })
})
