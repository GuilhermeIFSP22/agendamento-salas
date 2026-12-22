import { describe, expect, test } from 'vitest'
import { larguraMinimaGrade } from '@/lib/agenda-mobile'

describe('larguraMinimaGrade', () => {
  test('semana: 7 colunas legíveis + coluna das horas', () => {
    expect(larguraMinimaGrade('week', 6)).toBe(7 * 96 + 56)
  })
  test('dia com várias salas: uma coluna legível por sala', () => {
    expect(larguraMinimaGrade('day', 6)).toBe(6 * 112 + 56)
  })
  test('dia com até 2 salas e as outras visões: sem largura mínima', () => {
    expect(larguraMinimaGrade('day', 2)).toBeNull()
    expect(larguraMinimaGrade('month', 6)).toBeNull()
    expect(larguraMinimaGrade('agenda', 6)).toBeNull()
  })
})
