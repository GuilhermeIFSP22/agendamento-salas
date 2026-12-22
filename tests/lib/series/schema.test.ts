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

  test('série de 7 meses é recusada', () => {
    expect(mensagens({ ...base, data_fim: '2030-10-05' })).toContain('A série pode durar no máximo 6 meses.')
  })

  test('exatamente 6 meses passa', () => {
    expect(serieInputSchema.safeParse({ ...base, data_fim: '2030-09-05' }).success).toBe(true)
  })

  test('hora_fim igual ou antes de hora_inicio é recusada', () => {
    expect(serieInputSchema.safeParse({ ...base, hora_fim: '10:00' }).success).toBe(false)
    expect(serieInputSchema.safeParse({ ...base, hora_fim: '09:00' }).success).toBe(false)
  })

  test('data_fim antes de data_inicio é recusada', () => {
    expect(serieInputSchema.safeParse({ ...base, data_fim: '2030-03-01' }).success).toBe(false)
  })

  test('frequência desconhecida e hora malformada são recusadas', () => {
    expect(serieInputSchema.safeParse({ ...base, frequencia: 'diaria' }).success).toBe(false)
    expect(serieInputSchema.safeParse({ ...base, hora_inicio: '10h' }).success).toBe(false)
  })
})
