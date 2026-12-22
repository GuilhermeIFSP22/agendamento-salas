import { describe, expect, test } from 'vitest'
import { reservaInputSchema } from '@/lib/reservas/schema'

const base = {
  sala_id: '11111111-1111-4111-8111-111111111111',
  cliente_id: null,
  titulo: 'Reunião',
  inicio: '2030-03-05T11:00:00.000Z',
  fim: '2030-03-05T12:00:00.000Z',
}

describe('reservaInputSchema', () => {
  test('aceita reserva válida', () => {
    expect(reservaInputSchema.safeParse(base).success).toBe(true)
  })

  test('recusa fim antes ou igual ao início', () => {
    expect(reservaInputSchema.safeParse({ ...base, fim: base.inicio }).success).toBe(false)
    expect(reservaInputSchema.safeParse({ ...base, fim: '2030-03-05T10:00:00.000Z' }).success).toBe(false)
  })

  test('recusa título vazio ou só espaços', () => {
    expect(reservaInputSchema.safeParse({ ...base, titulo: '' }).success).toBe(false)
    expect(reservaInputSchema.safeParse({ ...base, titulo: '   ' }).success).toBe(false)
  })

  test('recusa título acima de 120 caracteres', () => {
    expect(reservaInputSchema.safeParse({ ...base, titulo: 'x'.repeat(121) }).success).toBe(false)
  })

  test('recusa sala inválida', () => {
    expect(reservaInputSchema.safeParse({ ...base, sala_id: 'abc' }).success).toBe(false)
  })

  test('remove espaços do título', () => {
    const r = reservaInputSchema.parse({ ...base, titulo: '  Reunião  ' })
    expect(r.titulo).toBe('Reunião')
  })
})

describe('paciente', () => {
  test('aceita nome do paciente com até 120 caracteres, sem espaços sobrando', () => {
    expect(reservaInputSchema.parse({ ...base, paciente: '  Maria Souza ' }).paciente).toBe('Maria Souza')
    expect(reservaInputSchema.safeParse({ ...base, paciente: 'x'.repeat(121) }).success).toBe(false)
  })
})
