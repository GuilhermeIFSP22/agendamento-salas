import { beforeEach, describe, expect, test } from 'vitest'
import type { PGlite } from '@electric-sql/pglite'
import { as, createDb, createProfissional, createSala, createUser, insertReserva } from './harness'

const D = '2030-03-05'
let db: PGlite
let admin: string
let subA: string
let subB: string
let loc: string

const h = (a: number, b: number, dia = D) => ({ inicio: `${dia} ${a}:00-03`, fim: `${dia} ${b}:00-03` })
const valorHora = (sala: string, v: number) =>
  db.query(
    `insert into salas_valor_hora (sala_id, valor) values ($1, $2) on conflict (sala_id) do update set valor = excluded.valor`,
    [sala, v],
  )
const gravado = async (reserva: string) =>
  (await db.query<{ valor_hora: string | null }>(`select valor_hora from reservas_valores where reserva_id = $1`, [reserva]))
    .rows[0]?.valor_hora ?? null
const criar = (sala: string, a = 10, b = 11) =>
  as(db, admin, (tx) => insertReserva(tx, { sala_id: sala, criado_por: admin, ...h(a, b) }))

beforeEach(async () => {
  db = await createDb()
  admin = await createUser(db, { nome: 'Admin', role: 'admin' })
  subA = await createSala(db, 'Sub A', { categoria: 'sublocatario' })
  subB = await createSala(db, 'Sub B', { categoria: 'sublocatario' })
  loc = await createSala(db, 'Loc')
  await valorHora(subA, 80)
  await valorHora(subB, 120)
})

describe('valor gravado na reserva', () => {
  test('reserva em sala por hora grava o valor atual', async () => {
    expect(Number(await gravado(await criar(subA)))).toBe(80)
  })

  test('reserva em sala mensal grava nulo', async () => {
    expect(await gravado(await criar(loc))).toBeNull()
  })

  test('editar só o título mantém o valor mesmo após reajuste', async () => {
    const r = await criar(subA)
    await valorHora(subA, 90)
    await as(db, admin, (tx) => tx.query(`update reservas set titulo = 'Outro' where id = $1`, [r]))
    expect(Number(await gravado(r))).toBe(80)
  })

  test('remarcar o horário adota o valor novo', async () => {
    const r = await criar(subA)
    await valorHora(subA, 90)
    await as(db, admin, (tx) => tx.query(`update reservas set inicio = $2, fim = $3 where id = $1`, [r, `${D} 12:00-03`, `${D} 14:00-03`]))
    expect(Number(await gravado(r))).toBe(90)
  })

  test('mudar de sala adota o valor da sala nova', async () => {
    const r = await criar(subA)
    await as(db, admin, (tx) => tx.query(`update reservas set sala_id = $2 where id = $1`, [r, subB]))
    expect(Number(await gravado(r))).toBe(120)
  })

  test('sala sem valor grava nulo', async () => {
    const semValor = await createSala(db, 'Sub C', { categoria: 'sublocatario' })
    expect(await gravado(await criar(semValor))).toBeNull()
  })
})

describe('acesso aos valores', () => {
  test('profissional e secretária não leem valores', async () => {
    await criar(subA)
    await db.query(`insert into salas_valores_mensais (sala_id, vigente_desde, valor) values ($1, '2030-01-01', 3000)`, [loc])
    const p = await createProfissional(db, { nome: 'P', salas: [subA] })
    const s = await createUser(db, { nome: 'S', role: 'secretaria' })
    for (const u of [p.id, s]) {
      for (const t of ['reservas_valores', 'salas_valor_hora', 'salas_valores_mensais']) {
        const r = await as(db, u, (tx) => tx.query(`select * from ${t}`))
        expect(r.rows, `${t}`).toHaveLength(0)
      }
    }
  })

  test('profissional não escreve em reservas_valores', async () => {
    const p = await createProfissional(db, { nome: 'P', salas: [subA] })
    const r = await as(db, p.id, (tx) =>
      insertReserva(tx, { sala_id: subA, criado_por: p.id, cliente_id: p.clienteId, ...h(12, 13) }),
    )
    await expect(
      as(db, p.id, (tx) => tx.query(`update reservas_valores set valor_hora = 1 where reserva_id = $1`, [r])),
    ).rejects.toMatchObject({ code: '42501' })
    await expect(
      as(db, p.id, (tx) => tx.query(`insert into reservas_valores (reserva_id, valor_hora) values (gen_random_uuid(), 1)`)),
    ).rejects.toMatchObject({ code: '42501' })
    expect(Number(await gravado(r))).toBe(80)
  })

  test('admin lê os valores', async () => {
    await criar(subA)
    const r = await as(db, admin, (tx) => tx.query(`select * from reservas_valores`))
    expect(r.rows).toHaveLength(1)
  })
})

describe('reservas feitas antes do valor existir', () => {
  test('cadastrar o valor por hora preenche as reservas futuras sem valor, e não as passadas', async () => {
    const subC = await createSala(db, 'Sub C', { categoria: 'sublocatario' })
    const futura = await criar(subC)
    const passada = await as(db, null, (tx) =>
      insertReserva(tx, { sala_id: subC, criado_por: admin, ...h(10, 11, '2020-03-05') }),
    )
    await valorHora(subC, 70)
    expect(Number(await gravado(futura))).toBe(70)
    expect(await gravado(passada)).toBeNull()
  })

  test('reajuste não muda reservas futuras que já têm valor', async () => {
    const r = await criar(subA)
    await valorHora(subA, 95)
    expect(Number(await gravado(r))).toBe(80)
  })

  test('cancelar mantém o valor gravado', async () => {
    const r = await criar(subA)
    await valorHora(subA, 95)
    await as(db, admin, (tx) => tx.query(`update reservas set status = 'cancelada' where id = $1`, [r]))
    expect(Number(await gravado(r))).toBe(80)
  })
})

describe('valor_mensal_vigente', () => {
  test('não-admin não executa', async () => {
    await db.query(`insert into salas_valores_mensais (sala_id, vigente_desde, valor) values ($1, '2030-01-01', 3000)`, [loc])
    const p = await createProfissional(db, { nome: 'P', salas: [loc] })
    await expect(
      as(db, p.id, (tx) => tx.query(`select valor_mensal_vigente($1, '2030-03-01')`, [loc])),
    ).rejects.toMatchObject({ code: '42501' })
  })

  test('pega a versão certa', async () => {
    await db.query(
      `insert into salas_valores_mensais (sala_id, vigente_desde, valor) values ($1, '2030-01-01', 3000), ($1, '2030-03-15', 3300)`,
      [loc],
    )
    const v = (dia: string) =>
      as(db, null, async (tx) => (await tx.query<{ v: string | null }>(`select valor_mensal_vigente($1, $2) as v`, [loc, dia])).rows[0].v)
    expect(await v('2029-12-31')).toBeNull()
    expect(Number(await v('2030-03-14'))).toBe(3000)
    expect(Number(await v('2030-03-15'))).toBe(3300)
  })
})
