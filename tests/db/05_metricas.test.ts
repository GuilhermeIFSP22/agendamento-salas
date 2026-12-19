import { beforeEach, describe, expect, test } from 'vitest'
import type { PGlite } from '@electric-sql/pglite'
import { as, createDb, createSala, createUser, insertReserva } from './harness'

// Semana 2030-03-04 (seg) .. 2030-03-08 (sex); horário 08–18 → 50 h disponíveis por sala.
const DIAS = ['2030-03-04', '2030-03-05', '2030-03-06', '2030-03-07', '2030-03-08']
const DE = '2030-03-04'
const ATE = '2030-03-10'
let db: PGlite
let admin: string
let basico: string
let salaA: string
let salaB: string

beforeEach(async () => {
  db = await createDb()
  admin = await createUser(db, { nome: 'Admin', role: 'admin' })
  basico = await createUser(db, { nome: 'Basico' })
  salaA = await createSala(db, 'Sala A', { ativa_desde: '2025-01-01' })
  salaB = await createSala(db, 'Sala B', { ativa_desde: '2025-01-01' })
  // Sala A: 08:00–13:00 todos os dias úteis = 25 h.
  for (const d of DIAS) await reserva(salaA, `${d} 08:00-03`, `${d} 13:00-03`)
})

async function reserva(sala: string, inicio: string, fim: string, extra: { status?: string; cliente_id?: string } = {}) {
  return as(db, admin, (tx) => insertReserva(tx, { sala_id: sala, criado_por: admin, inicio, fim, ...extra }))
}
const q = <T,>(sql: string, params: unknown[] = [], user = admin) =>
  as(db, user, (tx) => tx.query<T>(sql, params)).then((r) => r.rows)
const num = (v: unknown) => Number(v)

describe('ocupacao_por_sala', () => {
  test('calcula ocupação por sala e mantém salas sem uso', async () => {
    const rows = await q<{ nome: string; ocupacao: string; horas_disponiveis: string }>(
      `select nome, ocupacao, horas_disponiveis from ocupacao_por_sala($1, $2, null)`,
      [DE, ATE],
    )
    expect(rows.map((r) => [r.nome, num(r.ocupacao), num(r.horas_disponiveis)])).toEqual([
      ['Sala A', 0.5, 50],
      ['Sala B', 0, 50],
    ])
  })

  test('desconta dias de fechamento', async () => {
    await db.query(`insert into fechamentos (data, motivo) values ('2030-03-06', 'Feriado')`)
    const rows = await q<{ nome: string; ocupacao: string; horas_disponiveis: string }>(
      `select nome, ocupacao, horas_disponiveis from ocupacao_por_sala($1, $2, null)`,
      [DE, ATE],
    )
    expect(rows.map((r) => [r.nome, num(r.ocupacao), num(r.horas_disponiveis)])).toEqual([
      ['Sala A', 0.5, 40],
      ['Sala B', 0, 40],
    ])
  })

  test('sala desativada no meio do período conta só os dias ativos e continua aparecendo', async () => {
    await db.query(`insert into salas_inatividade (sala_id, de) values ($1, '2030-03-06')`, [salaB])
    const rows = await q<{ nome: string; horas_disponiveis: string }>(
      `select nome, horas_disponiveis from ocupacao_por_sala($1, $2, null) where nome = 'Sala B'`,
      [DE, ATE],
    )
    expect(rows.map((r) => num(r.horas_disponiveis))).toEqual([20])
  })

  test('período de inatividade encerrado volta a contar depois da reativação', async () => {
    await db.query(`insert into salas_inatividade (sala_id, de, ate) values ($1, '2030-03-06', '2030-03-08')`, [salaB])
    const rows = await q<{ horas_disponiveis: string }>(
      `select horas_disponiveis from ocupacao_por_sala($1, $2, null) where nome = 'Sala B'`,
      [DE, ATE],
    )
    expect(num(rows[0].horas_disponiveis)).toBe(30)
  })

  test('filtro de salas restringe o resultado', async () => {
    const rows = await q<{ nome: string }>(`select nome from ocupacao_por_sala($1, $2, $3)`, [DE, ATE, [salaB]])
    expect(rows).toEqual([{ nome: 'Sala B' }])
  })
})

describe('dashboard_kpis', () => {
  test('ocupação geral, sala mais usada, cancelamento e duração média', async () => {
    await reserva(salaB, '2030-03-05 14:00-03', '2030-03-05 15:00-03', { status: 'cancelada' })
    const [k] = await q<Record<string, unknown>>(`select * from dashboard_kpis($1, $2, null)`, [DE, ATE])
    expect(num(k.ocupacao_geral)).toBe(0.25)
    expect(k.sala_mais_usada).toBe('Sala A')
    expect(num(k.taxa_cancelamento)).toBeCloseTo(1 / 6, 4)
    expect(num(k.duracao_media_min)).toBe(300)
  })

  test('horário de pico vem do mapa de calor', async () => {
    await reserva(salaB, '2030-03-05 14:00-03', '2030-03-05 16:00-03')
    await reserva(salaA, '2030-03-05 14:00-03', '2030-03-05 16:00-03')
    const [k] = await q<{ pico_dow: number; pico_hora: number }>(
      `select pico_dow, pico_hora from dashboard_kpis($1, $2, null)`,
      [DE, ATE],
    )
    // Terça 08–13 (só A) = 50%; terça 14–16 (A e B) = 100%.
    expect([k.pico_dow, k.pico_hora]).toEqual([2, 14])
  })

  test('período sem reservas retorna zeros e nulos sem erro', async () => {
    const [k] = await q<Record<string, unknown>>(`select * from dashboard_kpis('2031-01-06', '2031-01-10', null)`)
    expect(num(k.ocupacao_geral)).toBe(0)
    expect(k.sala_mais_usada).toBeNull()
    expect(num(k.taxa_cancelamento)).toBe(0)
  })
})

describe('ocupacao_heatmap', () => {
  test('ocupa só as células da reserva', async () => {
    await reserva(salaB, '2030-03-05 14:00-03', '2030-03-05 16:00-03')
    const rows = await q<{ dow: number; hora: number; ocupacao: string }>(
      `select dow, hora, ocupacao from ocupacao_heatmap($1, $2, $3)`,
      [DE, ATE, [salaB]],
    )
    const cel = (d: number, h: number) => num(rows.find((r) => r.dow === d && r.hora === h)?.ocupacao)
    expect(cel(2, 14)).toBe(1)
    expect(cel(2, 15)).toBe(1)
    expect(cel(2, 10)).toBe(0)
    expect(rows.some((r) => r.hora === 7 || r.hora === 18)).toBe(false)
  })
})

describe('ocupacao_evolucao', () => {
  test('agrupa por semana', async () => {
    const rows = await q<{ periodo: string; ocupacao: string }>(
      `select periodo::text, ocupacao from ocupacao_evolucao($1, $2, null, 'semana')`,
      [DE, ATE],
    )
    expect(rows.map((r) => [r.periodo, num(r.ocupacao)])).toEqual([['2030-03-04', 0.25]])
  })
})

describe('ranking_clientes', () => {
  test('ordena por horas reservadas', async () => {
    const c1 = (await db.query<{ id: string }>(`insert into clientes (nome) values ('Pouco') returning id`)).rows[0].id
    const c2 = (await db.query<{ id: string }>(`insert into clientes (nome) values ('Muito') returning id`)).rows[0].id
    await reserva(salaB, '2030-03-05 08:00-03', '2030-03-05 09:00-03', { cliente_id: c1 })
    await reserva(salaB, '2030-03-06 08:00-03', '2030-03-06 12:00-03', { cliente_id: c2 })
    const rows = await q<{ nome: string; horas: string; reservas: number }>(
      `select nome, horas, reservas from ranking_clientes($1, $2, null, 10)`,
      [DE, ATE],
    )
    expect(rows.map((r) => [r.nome, num(r.horas), r.reservas])).toEqual([
      ['Muito', 4, 1],
      ['Pouco', 1, 1],
    ])
  })
})

describe('acesso', () => {
  test.each(['dashboard_kpis', 'ocupacao_por_sala', 'ocupacao_heatmap', 'ranking_clientes'])(
    '%s recusa usuário básico',
    async (fn) => {
      await expect(q(`select * from ${fn}($1, $2, null)`, [DE, ATE], basico)).rejects.toMatchObject({
        message: 'SOMENTE_ADMIN',
      })
    },
  )
})
