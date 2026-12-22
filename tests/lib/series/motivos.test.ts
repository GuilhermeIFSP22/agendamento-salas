import { describe, expect, test } from 'vitest'
import { ROTULO_MOTIVO, resumoTexto } from '@/lib/series/motivos'

describe('ROTULO_MOTIVO', () => {
  test('rótulos em pt-BR', () => {
    expect(ROTULO_MOTIVO).toEqual({
      ocupado: 'horário ocupado',
      fechado: 'unidade fechada',
      fora_do_horario: 'fora do horário de funcionamento',
      sala_inativa: 'sala inativa',
      passado: 'data no passado',
      dia_inexistente: 'dia inexistente no mês',
      pedido_pendente: 'há pedido de cancelamento pendente',
    })
  })
})

describe('resumoTexto', () => {
  test('X de Y sessões criadas', () => {
    expect(resumoTexto(10, 12)).toBe('10 de 12 sessões criadas')
  })

  test('singular', () => {
    expect(resumoTexto(1, 1)).toBe('1 de 1 sessão criada')
  })
})
