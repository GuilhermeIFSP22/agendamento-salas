import { beforeEach, describe, expect, test } from 'vitest'
import type { PGlite } from '@electric-sql/pglite'
import { as, createDb, createProfissional, createSala, createUser, insertReserva } from './harness'

let db: PGlite
let admin: string
let loc: string
let subA: string

const num = (v: unknown) => (v === null || v === undefined ? null : Number(v))
const q = async <T>(sql: string, params: unknown[] = [], user: string = admin) =>
  (await as(db, user, (tx) => tx.query<T>(sql, params))).rows
const mensal = (sala: string, desde: string, valor: number) =>
  db.query(`insert into salas_valores_mensais (sala_id, vigente_desde, valor) values ($1, $2, $3)`, [sala, desde, valor])
const reserva = (sala: string, dia: string, a: number, b: number, extra: { status?: string; cliente_id?: string } = {}) =>
  as(db, admin, (tx) =>
    insertReserva(tx, { sala_id: sala, criado_por: admin, inicio: `${dia} ${a}:00-03`, fim: `${dia} ${b}:00-03`, ...extra }),
  )
type Kpis = {
  faturamento_total: string
  faturamento_mensal: string
  faturamento_hora: string
  receita_perdida: string
  receita_por_hora_reservada: string | null
  reservas_sem_valor: number
  salas_sem_valor: number
}
const kpis = async (de = '2030-03-01', ate = '2030-03-31', salas: string[] | null = null) =>
  (await q<Kpis>(`select * from financeiro_kpis($1, $2, $3)`, [de, ate, salas]))[0]

beforeEach(async () => {
  db = await createDb()
  admin = await createUser(db, { nome: 'Admin', role: 'admin' })
  loc = await createSala(db, 'Loc')
  subA = await createSala(db, 'Sub A', { categoria: 'sublocatario' })
  await mensal(loc, '2030-01-01', 3100)
  await db.query(`insert into salas_valor_hora (sala_id, valor) values ($1, 80)`, [subA])
})

describe('faturamento mensal', () => {
  test('mês inteiro dá o valor mensal', async () => {
    expect(num((await kpis()).faturamento_mensal)).toBe(3100)
  })

  test('meio mês proporcional', async () => {
    expect(num((await kpis('2030-03-15', '2030-03-31')).faturamento_mensal)).toBe(1700)
  })

  test('reajuste no meio do período', async () => {
    await mensal(loc, '2030-03-15', 6200)
    expect(num((await kpis()).faturamento_mensal)).toBe(4800)
  })

  test('dias de sala inativa não contam', async () => {
    await db.query(`insert into salas_inatividade (sala_id, de) values ($1, '2030-03-16')`, [loc])
    expect(num((await kpis()).faturamento_mensal)).toBe(1500)
  })

  test('fechamentos contam (aluguel é do mês)', async () => {
    await db.query(`insert into fechamentos (data, motivo) values ('2030-03-06', 'Feriado')`)
    expect(num((await kpis()).faturamento_mensal)).toBe(3100)
  })

  test('filtro de salas', async () => {
    expect(num((await kpis('2030-03-01', '2030-03-31', [subA])).faturamento_mensal)).toBe(0)
  })
})

describe('faturamento por hora', () => {
  test('por hora soma horas × valor gravado e receita perdida soma canceladas', async () => {
    await reserva(subA, '2030-03-05', 10, 12)
    await reserva(subA, '2030-03-06', 10, 11, { status: 'cancelada' })
    await db.query(`update salas_valor_hora set valor = 999 where sala_id = $1`, [subA])
    const k = await kpis()
    expect(num(k.faturamento_hora)).toBe(160)
    expect(num(k.receita_perdida)).toBe(80)
    expect(num(k.receita_por_hora_reservada)).toBe(80)
    expect(num(k.faturamento_total)).toBe(3260)
  })

  test('reserva sem valor conta em reservas_sem_valor e soma zero', async () => {
    const subC = await createSala(db, 'Sub C', { categoria: 'sublocatario' })
    await reserva(subC, '2030-03-05', 10, 12)
    const k = await kpis()
    expect(k.reservas_sem_valor).toBe(1)
    expect(num(k.faturamento_hora)).toBe(0)
    expect(k.receita_por_hora_reservada).toBeNull()
  })

  test('reserva em sala mensal não conta como sem valor', async () => {
    await reserva(loc, '2030-03-05', 10, 12)
    expect((await kpis()).reservas_sem_valor).toBe(0)
  })
})

describe('salas_sem_valor', () => {
  test('conta salas mensais com algum dia ativo sem valor', async () => {
    await createSala(db, 'Loc sem valor')
    const tardia = await createSala(db, 'Loc tardia')
    await mensal(tardia, '2030-03-15', 1000)
    expect((await kpis()).salas_sem_valor).toBe(2)
  })
})

describe('por sala e evolução', () => {
  test('financeiro_por_sala e financeiro_evolucao com totais coerentes', async () => {
    const subB = await createSala(db, 'Sub B', { categoria: 'sublocatario' })
    await reserva(subA, '2030-03-05', 10, 12)
    const porSala = await q<{ nome: string; categoria: string; valor: string }>(
      `select nome, categoria, valor from financeiro_por_sala('2030-03-01', '2030-03-31', null)`,
    )
    expect(porSala.map((r) => [r.nome, r.categoria, num(r.valor)])).toEqual([
      ['Loc', 'locatario', 3100],
      ['Sub A', 'sublocatario', 160],
      ['Sub B', 'sublocatario', 0],
    ])
    expect(subB).toBeTruthy()

    const mes = await q<{ periodo: string; mensal: string; hora: string }>(
      `select periodo::text, mensal, hora from financeiro_evolucao('2030-03-01', '2030-03-31', null, 'mes')`,
    )
    expect(mes.map((r) => [r.periodo, num(r.mensal), num(r.hora)])).toEqual([['2030-03-01', 3100, 160]])

    const semanas = await q<{ mensal: string; hora: string }>(
      `select mensal, hora from financeiro_evolucao('2030-03-01', '2030-03-31', null)`,
    )
    expect(semanas.length).toBeGreaterThan(1)
    const soma = semanas.reduce((s, r) => s + Number(r.mensal) + Number(r.hora), 0)
    expect(Math.round(soma * 100) / 100).toBe(3260)
  })
})

describe('ranking_clientes', () => {
  test('ranking divide o mensal entre clientes da mesma sala', async () => {
    const c1 = await createProfissional(db, { nome: 'Um', salas: [loc, subA] })
    await createProfissional(db, { nome: 'Dois', salas: [loc] })
    await reserva(subA, '2030-03-05', 10, 12, { cliente_id: c1.clienteId })
    const rows = await q<{ nome: string; horas: string; reservas: number; valor: string }>(
      `select nome, horas, reservas, valor from ranking_clientes('2030-03-01', '2030-03-31', null, 10)`,
    )
    expect(rows.map((r) => [r.nome, num(r.horas), r.reservas, num(r.valor)])).toEqual([
      ['Um', 2, 1, 1710],
      ['Dois', 0, 0, 1550],
    ])
  })
})

describe('acesso', () => {
  const fns = ['financeiro_kpis', 'financeiro_por_sala', 'financeiro_evolucao', 'financeiro_mensal_dias']

  test.each(fns)('%s: não-admin recebe SOMENTE_ADMIN', async (fn) => {
    const s = await createUser(db, { nome: 'S', role: 'secretaria' })
    await expect(q(`select * from ${fn}('2030-03-01', '2030-03-31', null)`, [], s)).rejects.toMatchObject({
      message: 'SOMENTE_ADMIN',
    })
  })

  test.each(fns)('%s: anon não executa', async (fn) => {
    await expect(
      db.transaction(async (tx) => {
        await tx.exec('set local role anon')
        return tx.query(`select * from ${fn}('2030-03-01', '2030-03-31', null)`)
      }),
    ).rejects.toMatchObject({ code: '42501' })
  })
})
