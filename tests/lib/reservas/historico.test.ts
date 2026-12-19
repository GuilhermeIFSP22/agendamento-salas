import { describe, expect, test } from 'vitest'
import { descreverAlteracao } from '@/lib/reservas/historico'

const salas = [
  { id: 's1', nome: 'Sala 1' },
  { id: 's2', nome: 'Sala 2' },
]
const base = {
  sala_id: 's1',
  titulo: 'Reunião',
  inicio: '2030-03-05T11:00:00+00:00',
  fim: '2030-03-05T12:00:00+00:00',
  cliente_id: null,
  observacoes: null,
}

describe('descreverAlteracao', () => {
  test('mudança de horário em hora de São Paulo', () => {
    expect(descreverAlteracao(base, { ...base, inicio: '2030-03-05T12:00:00+00:00', fim: '2030-03-05T13:00:00+00:00' }, salas)).toEqual([
      'Horário: 05/03 08:00–09:00 → 05/03 09:00–10:00',
    ])
  })

  test('mudança de sala e título', () => {
    expect(descreverAlteracao(base, { ...base, sala_id: 's2', titulo: 'Treino' }, salas)).toEqual([
      'Sala: Sala 1 → Sala 2',
      'Título: Reunião → Treino',
    ])
  })

  test('observações e cliente aparecem de forma resumida', () => {
    expect(descreverAlteracao(base, { ...base, observacoes: 'x', cliente_id: 'c1' }, salas)).toEqual([
      'Cliente alterado',
      'Observações alteradas',
    ])
  })

  test('sem diferenças relevantes', () => {
    expect(descreverAlteracao(base, { ...base }, salas)).toEqual([])
  })
})
