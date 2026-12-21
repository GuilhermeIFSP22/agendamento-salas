import { beforeEach, describe, expect, test } from 'vitest'
import type { PGlite } from '@electric-sql/pglite'
import { as, createDb, createProfissional, createSala, createUser } from './harness'

let db: PGlite

beforeEach(async () => {
  db = await createDb()
})

const one = async <T>(p: Promise<{ rows: T[] }>) => (await p).rows[0]

describe('perfis', () => {
  test('novo usuário nasce profissional', async () => {
    const id = await createUser(db, { nome: 'X' })
    const r = await one(db.query<{ role: string }>(`select role from profiles where id = $1`, [id]))
    expect(r.role).toBe('profissional')
  })

  test('role basic é rejeitado', async () => {
    const id = await createUser(db, { nome: 'X' })
    await expect(db.query(`update profiles set role = 'basic' where id = $1`, [id])).rejects.toMatchObject({ code: '23514' })
  })
})

describe('categoria de sala', () => {
  test('sala nasce locatario e aceita sublocatario, mas rejeita outro valor', async () => {
    const s = await createSala(db, 'S')
    expect((await one(db.query<{ categoria: string }>(`select categoria from salas where id = $1`, [s]))).categoria).toBe('locatario')
    await db.query(`update salas set categoria = 'sublocatario' where id = $1`, [s])
    await expect(db.query(`update salas set categoria = 'outra' where id = $1`, [s])).rejects.toMatchObject({ code: '23514' })
  })
})

describe('clientes e pedidos', () => {
  test('um login só se liga a um cliente', async () => {
    const u = await createUser(db, { nome: 'P' })
    await db.query(`insert into clientes (nome, profile_id) values ('A', $1)`, [u])
    await expect(db.query(`insert into clientes (nome, profile_id) values ('B', $1)`, [u])).rejects.toMatchObject({ code: '23505' })
  })

  test('pedido duplicado por e-mail com caixa diferente é rejeitado', async () => {
    await db.query(`insert into solicitacoes_acesso (nome, email, telefone) values ('Ana', 'ana@x.com', '11999990000')`)
    await expect(
      db.query(`insert into solicitacoes_acesso (nome, email, telefone) values ('Ana', 'Ana@x.com', '11999990000')`),
    ).rejects.toMatchObject({ code: '23505' })
  })
})

describe('pode_ver_sala', () => {
  let salaLoc: string
  let salaSub: string
  beforeEach(async () => {
    salaLoc = await createSala(db, 'Loc')
    salaSub = await createSala(db, 'Sub', { categoria: 'sublocatario' })
  })

  const pode = (user: string, sala: string) =>
    as(db, user, async (tx) => (await tx.query<{ v: boolean }>(`select pode_ver_sala($1) as v`, [sala])).rows[0].v)

  test('admin vê qualquer sala', async () => {
    const admin = await createUser(db, { nome: 'A', role: 'admin' })
    expect(await pode(admin, salaLoc)).toBe(true)
  })

  test('secretária vê sublocatario e não vê locatario', async () => {
    const s = await createUser(db, { nome: 'S', role: 'secretaria' })
    expect(await pode(s, salaSub)).toBe(true)
    expect(await pode(s, salaLoc)).toBe(false)
  })

  test('profissional vê só as salas liberadas', async () => {
    const p = await createProfissional(db, { nome: 'P', salas: [salaLoc] })
    expect(await pode(p.id, salaLoc)).toBe(true)
    expect(await pode(p.id, salaSub)).toBe(false)
  })

  test('profissional desativado não vê nada', async () => {
    const p = await createProfissional(db, { nome: 'P', salas: [salaLoc] })
    await db.query(`update profiles set ativo = false where id = $1`, [p.id])
    expect(await pode(p.id, salaLoc)).toBe(false)
  })
})

describe('eh_minha_reserva', () => {
  test('dono só pelo cliente da reserva (criar não basta)', async () => {
    const p = await createProfissional(db, { nome: 'P', salas: [] })
    const outro = await createUser(db, { nome: 'O' })
    const minha = (criado: string, cliente: string | null) =>
      as(db, p.id, async (tx) => (await tx.query<{ v: boolean }>(`select eh_minha_reserva($1, $2) as v`, [criado, cliente])).rows[0].v)
    expect(await minha(p.id, null)).toBe(false)
    expect(await minha(outro, p.clienteId)).toBe(true)
    expect(await minha(outro, null)).toBe(false)
  })
})
