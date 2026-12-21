import { describe, expect, test } from 'vitest'
import { rotuloValorSala, valorVigente } from '@/lib/financeiro/valores'

const n = (s: string) => s.replace(/\u00a0/g, ' ')

describe('valorVigente', () => {
  const versoes = [
    { vigente_desde: '2030-03-15', valor: 3300 },
    { vigente_desde: '2030-01-01', valor: 3000 },
  ]
  test('pega a maior data que não passa do dia', () => {
    expect(valorVigente(versoes, '2030-03-14')).toBe(3000)
    expect(valorVigente(versoes, '2030-03-15')).toBe(3300)
    expect(valorVigente(versoes, '2031-01-01')).toBe(3300)
  })
  test('nulo antes da primeira versão ou sem versões', () => {
    expect(valorVigente(versoes, '2029-12-31')).toBeNull()
    expect(valorVigente([], '2030-01-01')).toBeNull()
  })
})

describe('rotuloValorSala', () => {
  test('sublocatário mostra o valor por hora', () => {
    expect(n(rotuloValorSala('sublocatario', 80, null))).toBe('R$ 80,00 / hora')
  })
  test('locatário mostra o valor mensal', () => {
    expect(n(rotuloValorSala('locatario', null, 3000))).toBe('R$ 3.000,00 / mês')
  })
  test('sem valor mostra travessão', () => {
    expect(rotuloValorSala('locatario', 80, null)).toBe('—')
    expect(rotuloValorSala('sublocatario', null, 3000)).toBe('—')
  })
})
