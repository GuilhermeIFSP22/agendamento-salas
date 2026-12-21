import { beforeEach, describe, expect, test } from 'vitest'
import type { PGlite } from '@electric-sql/pglite'
import { as, createDb, createProfissional, createSala, createUser, insertReserva } from './harness'

const D = '2030-03-05'
let db: PGlite
let admin: string
let sec: string
let salaSub: string
let salaLoc: string
let P: { id: string; clienteId: string }
let Q: { id: string; clienteId: string }
let reservaQ: string

const affected = (r: { affectedRows?: number }) => r.affectedRows ?? 0
const h = (a: number, b: number) => ({ inicio: `${D} ${a}:00-03`, fim: `${D} ${b}:00-03` })

beforeEach(async () => {
  db = await createDb()
  admin = await createUser(db, { nome: 'Admin', role: 'admin' })
  sec = await createUser(db, { nome: 'Sec', role: 'secretaria' })
  salaSub = await createSala(db, 'Sub', { categoria: 'sublocatario' })
  salaLoc = await createSala(db, 'Loc')
  P = await createProfissional(db, { nome: 'P', salas: [salaSub] })
  Q = await createProfissional(db, { nome: 'Q', salas: [salaSub] })
  reservaQ = await as(db, Q.id, (tx) =>
    insertReserva(tx, { sala_id: salaSub, criado_por: Q.id, cliente_id: Q.clienteId, titulo: 'Sigilo', ...h(10, 11) }),
  )
  await as(db, admin, (tx) => insertReserva(tx, { sala_id: salaLoc, criado_por: admin, ...h(10, 11) }))
})

describe('profissional', () => {
  test('não lê reserva alheia', async () => {
    const r = await as(db, P.id, (tx) => tx.query(`select titulo from reservas`))
    expect(r.rows).toHaveLength(0)
  })

  test('vê reserva alheia só como ocupado', async () => {
    const r = await as(db, P.id, (tx) =>
      tx.query(`select * from agenda_ocupado('${D} 00:00-03', '${D} 23:59-03')`),
    )
    expect(r.rows).toHaveLength(1)
    expect(Object.keys(r.rows[0] as object).sort()).toEqual(['fim', 'inicio', 'sala_id'])
  })

  test('ocupado não inclui as próprias reservas nem salas não liberadas', async () => {
    await as(db, P.id, (tx) => insertReserva(tx, { sala_id: salaSub, criado_por: P.id, cliente_id: P.clienteId, ...h(12, 13) }))
    const r = await as(db, P.id, (tx) =>
      tx.query<{ sala_id: string }>(`select sala_id from agenda_ocupado('${D} 00:00-03', '${D} 23:59-03')`),
    )
    expect(r.rows.map((x) => x.sala_id)).toEqual([salaSub])
  })

  test('cria em sala liberada em nome do próprio cliente', async () => {
    const id = await as(db, P.id, (tx) =>
      insertReserva(tx, { sala_id: salaSub, criado_por: P.id, cliente_id: P.clienteId, ...h(12, 13) }),
    )
    expect(id).toBeTruthy()
  })

  test('não cria em sala não liberada', async () => {
    await expect(
      as(db, P.id, (tx) => insertReserva(tx, { sala_id: salaLoc, criado_por: P.id, cliente_id: P.clienteId, ...h(12, 13) })),
    ).rejects.toMatchObject({ code: '42501' })
  })

  test('não cria em nome de outro cliente', async () => {
    await expect(
      as(db, P.id, (tx) => insertReserva(tx, { sala_id: salaSub, criado_por: P.id, cliente_id: Q.clienteId, ...h(12, 13) })),
    ).rejects.toMatchObject({ code: '42501' })
  })

  test('não troca o cliente da própria reserva', async () => {
    const minha = await as(db, P.id, (tx) =>
      insertReserva(tx, { sala_id: salaSub, criado_por: P.id, cliente_id: P.clienteId, ...h(12, 13) }),
    )
    await expect(
      as(db, P.id, (tx) => tx.query(`update reservas set cliente_id = $2 where id = $1`, [minha, Q.clienteId])),
    ).rejects.toMatchObject({ code: '42501' })
  })

  test('não altera reserva alheia', async () => {
    const r = await as(db, P.id, (tx) => tx.query(`update reservas set titulo = 'X' where id = $1`, [reservaQ]))
    expect(affected(r)).toBe(0)
  })

  test('reserva criada pela secretária para ele não aparece como ocupado', async () => {
    await as(db, sec, (tx) => insertReserva(tx, { sala_id: salaSub, criado_por: sec, cliente_id: P.clienteId, ...h(14, 15) }))
    const r = await as(db, P.id, (tx) => tx.query(`select * from agenda_ocupado('${D} 00:00-03', '${D} 23:59-03')`))
    expect(r.rows).toHaveLength(1)
  })

  test('edita reserva criada pela secretária para ele', async () => {
    const r1 = await as(db, sec, (tx) =>
      insertReserva(tx, { sala_id: salaSub, criado_por: sec, cliente_id: P.clienteId, ...h(14, 15) }),
    )
    const r = await as(db, P.id, (tx) => tx.query(`update reservas set titulo = 'Novo' where id = $1`, [r1]))
    expect(affected(r)).toBe(1)
  })

  test('reserva criada por ele mas passada para outro cliente deixa de ser dele', async () => {
    const r1 = await as(db, P.id, (tx) =>
      insertReserva(tx, { sala_id: salaSub, criado_por: P.id, cliente_id: P.clienteId, titulo: 'Agora é de Q', ...h(14, 15) }),
    )
    await as(db, sec, (tx) => tx.query(`update reservas set cliente_id = $2 where id = $1`, [r1, Q.clienteId]))
    const lidas = await as(db, P.id, (tx) => tx.query(`select id from reservas where id = $1`, [r1]))
    expect(lidas.rows).toHaveLength(0)
    const ocup = await as(db, P.id, (tx) =>
      tx.query(`select * from agenda_ocupado('${D} 00:00-03', '${D} 23:59-03')`),
    )
    expect(ocup.rows).toHaveLength(2) // a de Q de antes + esta
  })

  test('perde a reserva quando a sala é retirada', async () => {
    await as(db, P.id, (tx) => insertReserva(tx, { sala_id: salaSub, criado_por: P.id, cliente_id: P.clienteId, ...h(12, 13) }))
    await db.query(`delete from clientes_salas where cliente_id = $1`, [P.clienteId])
    const r = await as(db, P.id, (tx) => tx.query(`select id from reservas`))
    expect(r.rows).toHaveLength(0)
  })

  test('lê só o próprio cliente e não cadastra cliente', async () => {
    const r = await as(db, P.id, (tx) => tx.query<{ id: string }>(`select id from clientes`))
    expect(r.rows.map((x) => x.id)).toEqual([P.clienteId])
    await expect(as(db, P.id, (tx) => tx.query(`insert into clientes (nome) values ('X')`))).rejects.toMatchObject({
      code: '42501',
    })
  })

  test('vê só as salas liberadas', async () => {
    const r = await as(db, P.id, (tx) => tx.query<{ id: string }>(`select id from salas`))
    expect(r.rows.map((x) => x.id)).toEqual([salaSub])
  })
})

describe('secretária', () => {
  test('vê só salas e reservas sublocatario', async () => {
    const s = await as(db, sec, (tx) => tx.query<{ id: string }>(`select id from salas`))
    const r = await as(db, sec, (tx) => tx.query<{ id: string }>(`select id from reservas`))
    expect(s.rows.map((x) => x.id)).toEqual([salaSub])
    expect(r.rows.map((x) => x.id)).toEqual([reservaQ])
  })

  test('remarca reserva de outra pessoa em sala sublocatario', async () => {
    const r = await as(db, sec, (tx) =>
      tx.query(`update reservas set inicio = $2, fim = $3 where id = $1`, [reservaQ, `${D} 15:00-03`, `${D} 16:00-03`]),
    )
    expect(affected(r)).toBe(1)
  })

  test('não move reserva para sala locatario', async () => {
    await expect(
      as(db, sec, (tx) => tx.query(`update reservas set sala_id = $2 where id = $1`, [reservaQ, salaLoc])),
    ).rejects.toMatchObject({ code: '42501' })
  })

  test('não cria reserva em sala locatario', async () => {
    await expect(
      as(db, sec, (tx) => insertReserva(tx, { sala_id: salaLoc, criado_por: sec, ...h(12, 13) })),
    ).rejects.toMatchObject({ code: '42501' })
  })

  test('cadastra e lê clientes', async () => {
    await as(db, sec, (tx) => tx.query(`insert into clientes (nome) values ('Novo')`))
    const r = await as(db, sec, (tx) => tx.query(`select id from clientes`))
    expect(r.rows.length).toBe(3)
  })

  test('não lê pedidos de acesso nem salas liberadas', async () => {
    const a = await as(db, sec, (tx) => tx.query(`select * from clientes_salas`))
    const b = await as(db, sec, (tx) => tx.query(`select * from solicitacoes_acesso`))
    expect(a.rows).toHaveLength(0)
    expect(b.rows).toHaveLength(0)
  })
})

describe('admin', () => {
  test('vê tudo', async () => {
    const s = await as(db, admin, (tx) => tx.query(`select id from salas`))
    const r = await as(db, admin, (tx) => tx.query(`select id from reservas`))
    const cs = await as(db, admin, (tx) => tx.query(`select * from clientes_salas`))
    expect(s.rows).toHaveLength(2)
    expect(r.rows).toHaveLength(2)
    expect(cs.rows).toHaveLength(2)
  })
})
