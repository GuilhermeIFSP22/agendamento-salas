import { beforeEach, describe, expect, test } from 'vitest'
import type { PGlite } from '@electric-sql/pglite'
import { as, createDb, createProfissional, createSala, createUser, insertReserva } from './harness'

let db: PGlite
let admin: string

beforeEach(async () => {
  db = await createDb()
  admin = await createUser(db, { nome: 'Admin', role: 'admin' })
})

const comoServico = (sql: string, params: unknown[] = []) =>
  db.transaction(async (tx) => {
    await tx.exec('set local role service_role')
    return tx.query(sql, params)
  })

const registrar = (email: string, ip = 'ip1') =>
  comoServico(`select registrar_solicitacao('Ana', $1, '11999990000', $2)`, [email, ip])

const pedidos = async () => (await db.query<{ n: number }>(`select count(*)::int as n from solicitacoes_acesso`)).rows[0].n

describe('registrar_solicitacao', () => {
  test('grava pedido', async () => {
    await registrar('ana@x.com')
    expect(await pedidos()).toBe(1)
  })

  test('ignora e-mail repetido com outra caixa', async () => {
    await registrar('ana@x.com')
    await expect(registrar('ANA@x.com')).resolves.toBeTruthy()
    expect(await pedidos()).toBe(1)
  })

  test('ignora e-mail que já tem login', async () => {
    await db.query(`update profiles set email = 'adm@x.com' where id = $1`, [admin])
    await registrar('Adm@x.com')
    expect(await pedidos()).toBe(0)
  })

  test('sexto pedido do mesmo ip na hora é ignorado', async () => {
    for (let i = 1; i <= 6; i++) await registrar(`p${i}@x.com`, 'mesmo-ip')
    expect(await pedidos()).toBe(5)
  })

  test('authenticated não executa', async () => {
    await expect(
      as(db, admin, (tx) => tx.query(`select registrar_solicitacao('A', 'a@x.com', '11999990000', 'ip')`)),
    ).rejects.toMatchObject({ code: '42501' })
  })
})

describe('aprovar_solicitacao', () => {
  let salaA: string
  let salaB: string
  let pedido: string
  let novoUser: string

  beforeEach(async () => {
    salaA = await createSala(db, 'A')
    salaB = await createSala(db, 'B', { categoria: 'sublocatario' })
    await registrar('ana@x.com')
    pedido = (await db.query<{ id: string }>(`select id from solicitacoes_acesso`)).rows[0].id
    novoUser = await createUser(db, { nome: '' }) // simula o usuário criado pelo convite
  })

  const aprovar = (user: string, salas: string[] | null) =>
    as(db, user, (tx) =>
      tx.query<{ v: string }>(`select aprovar_solicitacao($1, $2, $3) as v`, [pedido, novoUser, salas]),
    )

  test('cria cliente ligado, salas e remove pedido', async () => {
    const r = await aprovar(admin, [salaA, salaB])
    const clienteId = r.rows[0].v
    const c = await db.query<{ nome: string; email: string; telefone: string; profile_id: string }>(
      `select nome, email, telefone, profile_id from clientes where id = $1`,
      [clienteId],
    )
    expect(c.rows[0]).toEqual({ nome: 'Ana', email: 'ana@x.com', telefone: '11999990000', profile_id: novoUser })
    const cs = await db.query(`select sala_id from clientes_salas where cliente_id = $1`, [clienteId])
    expect(cs.rows).toHaveLength(2)
    const p = await db.query<{ role: string; nome: string }>(`select role, nome from profiles where id = $1`, [novoUser])
    expect(p.rows[0]).toEqual({ role: 'profissional', nome: 'Ana' })
    expect(await pedidos()).toBe(0)
  })

  test('liga a cliente existente sem login com o mesmo e-mail', async () => {
    const existente = (
      await db.query<{ id: string }>(`insert into clientes (nome, email) values ('Ana Antiga', 'ANA@x.com') returning id`)
    ).rows[0].id
    const r = await aprovar(admin, [salaA])
    expect(r.rows[0].v).toBe(existente)
    const n = await db.query<{ n: number }>(`select count(*)::int as n from clientes`)
    expect(n.rows[0].n).toBe(1)
  })

  test('segunda aprovação do mesmo pedido para o mesmo login devolve o cliente já criado, sem erro', async () => {
    const primeira = (await aprovar(admin, [salaA])).rows[0].v
    const segunda = (await aprovar(admin, [salaA])).rows[0].v
    expect(segunda).toBe(primeira)
  })

  test('exige ao menos uma sala', async () => {
    await expect(aprovar(admin, [])).rejects.toMatchObject({ message: 'SALAS_OBRIGATORIAS' })
    await expect(aprovar(admin, null)).rejects.toMatchObject({ message: 'SALAS_OBRIGATORIAS' })
  })

  test('pedido inexistente', async () => {
    await db.query(`delete from solicitacoes_acesso`)
    await expect(aprovar(admin, [salaA])).rejects.toMatchObject({ message: 'SOLICITACAO_NAO_ENCONTRADA' })
  })

  test('não-admin não aprova', async () => {
    const sec = await createUser(db, { nome: 'S', role: 'secretaria' })
    await expect(aprovar(sec, [salaA])).rejects.toMatchObject({ message: 'SOMENTE_ADMIN' })
  })
})

describe('salas liberadas', () => {
  test('definir_salas_cliente substitui o conjunto', async () => {
    const a = await createSala(db, 'A')
    const b = await createSala(db, 'B')
    const p = await createProfissional(db, { nome: 'P', salas: [a] })
    await as(db, admin, (tx) => tx.query(`select definir_salas_cliente($1, $2)`, [p.clienteId, [b]]))
    const r = await db.query<{ sala_id: string }>(`select sala_id from clientes_salas where cliente_id = $1`, [p.clienteId])
    expect(r.rows.map((x) => x.sala_id)).toEqual([b])
    await expect(
      as(db, admin, (tx) => tx.query(`select definir_salas_cliente($1, $2)`, [p.clienteId, []])),
    ).rejects.toMatchObject({ message: 'SALAS_OBRIGATORIAS' })
  })

  test('reservas_futuras_fora conta só futuras confirmadas do cliente fora das salas mantidas', async () => {
    const a = await createSala(db, 'A')
    const b = await createSala(db, 'B')
    const p = await createProfissional(db, { nome: 'P', salas: [a, b] })
    await insertReserva(db, { sala_id: b, criado_por: p.id, cliente_id: p.clienteId, inicio: '2030-03-05 10:00-03', fim: '2030-03-05 11:00-03' })
    await insertReserva(db, { sala_id: b, criado_por: p.id, cliente_id: p.clienteId, inicio: '2030-03-06 10:00-03', fim: '2030-03-06 11:00-03', status: 'cancelada' })
    await insertReserva(db, { sala_id: b, criado_por: admin, cliente_id: p.clienteId, inicio: '2020-03-03 10:00-03', fim: '2020-03-03 11:00-03' })
    await insertReserva(db, { sala_id: a, criado_por: p.id, cliente_id: p.clienteId, inicio: '2030-03-07 10:00-03', fim: '2030-03-07 11:00-03' })
    const r = await as(db, admin, (tx) =>
      tx.query<{ n: number }>(`select reservas_futuras_fora($1, $2) as n`, [p.clienteId, [a]]),
    )
    expect(r.rows[0].n).toBe(1)
  })
})
