import { describe, expect, test } from 'vitest'
import { opcoesFim, opcoesInicio, paraMinutos, paraHora } from '@/lib/reservas/disponibilidade'

const faixa: [string, string] = ['08:00', '12:00']
const base = { faixa, granularidade: 30, ocupados: [] as { inicio: number; fim: number }[] }

describe('conversões', () => {
  test('HH:MM ↔ minutos', () => {
    expect(paraMinutos('08:30')).toBe(510)
    expect(paraHora(510)).toBe('08:30')
  })
})

describe('opcoesInicio', () => {
  test('dia livre: todos os horários do funcionamento, sem o horário de fechamento', () => {
    expect(opcoesInicio(base)).toEqual(['08:00', '08:30', '09:00', '09:30', '10:00', '10:30', '11:00', '11:30'])
  })

  test('dia fechado não tem horários', () => {
    expect(opcoesInicio({ ...base, faixa: null })).toEqual([])
  })

  test('remove horários ocupados (reserva 09:00–10:00)', () => {
    const ocupados = [{ inicio: paraMinutos('09:00'), fim: paraMinutos('10:00') }]
    expect(opcoesInicio({ ...base, ocupados })).toEqual(['08:00', '08:30', '10:00', '10:30', '11:00', '11:30'])
  })

  test('respeita o mínimo (agora) para usuário básico', () => {
    expect(opcoesInicio({ ...base, minimo: paraMinutos('10:10') })).toEqual(['10:00', '10:30', '11:00', '11:30'])
  })

  test('granularidade de 60 minutos', () => {
    expect(opcoesInicio({ ...base, granularidade: 60 })).toEqual(['08:00', '09:00', '10:00', '11:00'])
  })
})

describe('opcoesFim', () => {
  test('vai até o fechamento quando não há reservas depois', () => {
    expect(opcoesFim('10:30', base)).toEqual(['11:00', '11:30', '12:00'])
  })

  test('para no início da próxima reserva', () => {
    const ocupados = [{ inicio: paraMinutos('10:00'), fim: paraMinutos('11:00') }]
    expect(opcoesFim('08:30', { ...base, ocupados })).toEqual(['09:00', '09:30', '10:00'])
  })

  test('início inválido não tem fins', () => {
    const ocupados = [{ inicio: paraMinutos('09:00'), fim: paraMinutos('10:00') }]
    expect(opcoesFim('09:00', { ...base, ocupados })).toEqual([])
    expect(opcoesFim('', base)).toEqual([])
  })
})

describe('ocupadosDoDia', () => {
  test('converte reservas do dia para minutos em SP, ignora a própria e canceladas', async () => {
    const { ocupadosDoDia } = await import('@/lib/reservas/disponibilidade')
    const rs = [
      { id: 'a', inicio: '2030-03-05T12:00:00Z', fim: '2030-03-05T13:30:00Z', status: 'confirmada' }, // 09:00–10:30 SP
      { id: 'b', inicio: '2030-03-05T15:00:00Z', fim: '2030-03-05T16:00:00Z', status: 'confirmada' }, // própria
      { id: 'c', inicio: '2030-03-05T17:00:00Z', fim: '2030-03-05T18:00:00Z', status: 'cancelada' },
      { id: 'd', inicio: '2030-03-06T12:00:00Z', fim: '2030-03-06T13:00:00Z', status: 'confirmada' }, // outro dia
    ]
    expect(ocupadosDoDia(rs, '2030-03-05', 'b')).toEqual([{ inicio: 540, fim: 630 }])
  })
})
