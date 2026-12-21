import { describe, expect, test } from 'vitest'
import { formatDuracao, formatMoeda, formatPercent, granularidadeEvolucao, parseFiltros, resolvePeriodo } from '@/lib/dashboard/periodos'

const hoje = new Date(2030, 2, 13) // quarta 13/03/2030

describe('resolvePeriodo', () => {
  test('mês corrente', () => {
    expect(resolvePeriodo('mes', hoje)).toEqual({ de: '2030-03-01', ate: '2030-03-31' })
  })
  test('semana corrente de segunda a domingo', () => {
    expect(resolvePeriodo('semana', hoje)).toEqual({ de: '2030-03-11', ate: '2030-03-17' })
  })
  test('últimos 30 e 90 dias incluem hoje', () => {
    expect(resolvePeriodo('30d', hoje)).toEqual({ de: '2030-02-12', ate: '2030-03-13' })
    expect(resolvePeriodo('90d', hoje)).toEqual({ de: '2029-12-14', ate: '2030-03-13' })
  })
  test('personalizado usa as datas informadas e inverte se vierem trocadas', () => {
    expect(resolvePeriodo('custom', hoje, { de: '2030-01-01', ate: '2030-01-31' })).toEqual({ de: '2030-01-01', ate: '2030-01-31' })
    expect(resolvePeriodo('custom', hoje, { de: '2030-01-31', ate: '2030-01-01' })).toEqual({ de: '2030-01-01', ate: '2030-01-31' })
  })
  test('personalizado sem datas válidas cai no mês corrente', () => {
    expect(resolvePeriodo('custom', hoje, { de: 'x', ate: '' })).toEqual({ de: '2030-03-01', ate: '2030-03-31' })
  })
})

describe('granularidadeEvolucao', () => {
  test('semanal até 120 dias, mensal acima', () => {
    expect(granularidadeEvolucao('2030-01-01', '2030-03-31')).toBe('semana')
    expect(granularidadeEvolucao('2030-01-01', '2030-07-19')).toBe('mes')
  })
})

describe('formatadores', () => {
  test('percentual com uma casa e vírgula', () => {
    expect(formatPercent(0.6234)).toBe('62,3%')
    expect(formatPercent(0)).toBe('0,0%')
  })
  test('duração em horas e minutos', () => {
    expect(formatDuracao(90)).toBe('1h 30min')
    expect(formatDuracao(120)).toBe('2h')
    expect(formatDuracao(45)).toBe('45min')
    expect(formatDuracao(null)).toBe('—')
  })
})

describe('parseFiltros', () => {
  test('lê preset, datas e salas da URL', () => {
    const f = parseFiltros({ preset: 'custom', de: '2030-01-01', ate: '2030-01-31', salas: '11111111-1111-4111-8111-111111111111,22222222-2222-4222-8222-222222222222' }, hoje)
    expect(f).toEqual({ preset: 'custom', de: '2030-01-01', ate: '2030-01-31', salas: ['11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222'] })
  })
  test('padrão: últimos 30 dias, todas as salas', () => {
    expect(parseFiltros({}, hoje)).toEqual({ preset: '30d', de: '2030-02-12', ate: '2030-03-13', salas: null })
  })
  test('ignora ids de sala inválidos', () => {
    expect(parseFiltros({ salas: "x,1';drop" }, hoje).salas).toBeNull()
  })
  test('preset desconhecido vira padrão', () => {
    expect(parseFiltros({ preset: 'hack' }, hoje).preset).toBe('30d')
  })
})

describe('formatMoeda', () => {
  const n = (s: string) => s.replace(/\u00a0/g, ' ')
  test('formata em reais', () => {
    expect(n(formatMoeda(1234.5))).toBe('R$ 1.234,50')
    expect(n(formatMoeda(0))).toBe('R$ 0,00')
  })
  test('nulo vira travessão', () => {
    expect(formatMoeda(null)).toBe('—')
    expect(formatMoeda(undefined)).toBe('—')
  })
})