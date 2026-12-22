import { describe, expect, test } from 'vitest'
import { serieInputSchema } from '@/lib/series/schema'

const base = {
  sala_id: '11111111-1111-4111-8111-111111111111',
  cliente_id: null,
  titulo: 'Terapia',
  observacoes: null,
  frequencia: 'semanal' as const,
  data_inicio: '2030-03-05',
  data_fim: '2030-03-26',
  hora_inicio: '10:00',
  hora_fim: '11:00',
}

function mensagens(input: unknown): string[] {
  const r = serieInputSchema.safeParse(input)
  return r.success ? [] : r.error.issues.map((i) => i.message)
}

describe('serieInputSchema', () => {
  test('entrada válida passa', () => {
    expect(serieInputSchema.safeParse(base).success).toBe(true)
  })

  test('série de 13 meses é recusada', () => {
    expect(mensagens({ ...base, data_fim: '2031-04-05' })).toContain('A série pode durar no máximo 12 meses.')
  })

  test('exatamente 12 meses passa', () => {
    expect(serieInputSchema.safeParse({ ...base, data_fim: '2031-03-05' }).success).toBe(true)
  })

  test('personalizada exige unidade e, em semanas, ao menos um dia', () => {
    expect(mensagens({ ...base, frequencia: 'personalizada', intervalo: 1 })).toContain('Regra de repetição inválida.')
    expect(mensagens({ ...base, frequencia: 'personalizada', intervalo: 1, unidade: 'semana', dias_semana: [] })).toContain('Escolha ao menos um dia da semana.')
    expect(serieInputSchema.safeParse({ ...base, frequencia: 'personalizada', intervalo: 2, unidade: 'semana', dias_semana: [1, 3] }).success).toBe(true)
  })

  test('novas frequências são aceitas', () => {
    expect(serieInputSchema.safeParse({ ...base, frequencia: 'diaria' }).success).toBe(true)
    expect(serieInputSchema.safeParse({ ...base, frequencia: 'anual' }).success).toBe(true)
  })

  test('hora_fim igual ou antes de hora_inicio é recusada', () => {
    expect(serieInputSchema.safeParse({ ...base, hora_fim: '10:00' }).success).toBe(false)
    expect(serieInputSchema.safeParse({ ...base, hora_fim: '09:00' }).success).toBe(false)
  })

  test('data_fim antes de data_inicio é recusada', () => {
    expect(serieInputSchema.safeParse({ ...base, data_fim: '2030-03-01' }).success).toBe(false)
  })

  test('frequência desconhecida e hora malformada são recusadas', () => {
    expect(serieInputSchema.safeParse({ ...base, frequencia: 'horaria' }).success).toBe(false)
    expect(serieInputSchema.safeParse({ ...base, hora_inicio: '10h' }).success).toBe(false)
  })
})
