import { describe, expect, test } from 'vitest'
import { selecaoBateEmReserva, temConflito } from '@/lib/reservas/conflito'

const h = (hora: number, min = 0) => new Date(2026, 11, 23, hora, min)
const bloco = (id: string, sala: string, ini: Date, fim: Date) => ({ id, resourceId: sala, start: ini, end: fim })

// Sala A: 10–12. Sala B: 10–11 (bloco "Ocupado" de outra pessoa).
const eventos = [bloco('r1', 'A', h(10), h(12)), bloco('ocupado-B', 'B', h(10), h(11))]

describe('temConflito', () => {
  test('recusa horário igual ao de uma reserva existente na mesma sala', () => {
    expect(temConflito(eventos, 'A', h(10), h(12))).toBe(true)
  })

  test('recusa seleção arrastada que passa por cima de parte da reserva', () => {
    expect(temConflito(eventos, 'A', h(9), h(10, 30))).toBe(true)
    expect(temConflito(eventos, 'A', h(11, 30), h(13))).toBe(true)
    expect(temConflito(eventos, 'A', h(9), h(13))).toBe(true)
  })

  test('aceita horário encostado (termina quando a outra começa)', () => {
    expect(temConflito(eventos, 'A', h(9), h(10))).toBe(false)
    expect(temConflito(eventos, 'A', h(12), h(13))).toBe(false)
  })

  test('aceita o mesmo horário em outra sala', () => {
    expect(temConflito(eventos, 'C', h(10), h(12))).toBe(false)
  })

  test('bloco "Ocupado" (reserva alheia) também conta', () => {
    expect(temConflito(eventos, 'B', h(10, 30), h(11, 30))).toBe(true)
  })

  test('ao mover uma reserva, ela não conflita consigo mesma', () => {
    expect(temConflito(eventos, 'A', h(11), h(13), 'r1')).toBe(false)
  })
})

describe('selecaoBateEmReserva', () => {
  test('arrasto que passa por cima de um bloco de qualquer sala exibida é recusado', () => {
    expect(selecaoBateEmReserva(eventos, ['A', 'B', 'C'], h(9), h(10, 30))).toBe(true)
    expect(selecaoBateEmReserva(eventos, ['B', 'C'], h(10, 30), h(12))).toBe(true)
  })

  test('arrasto num horário livre em todas as salas exibidas é aceito', () => {
    expect(selecaoBateEmReserva(eventos, ['A', 'B', 'C'], h(12), h(13))).toBe(false)
    expect(selecaoBateEmReserva(eventos, ['A', 'B', 'C'], h(8), h(10))).toBe(false)
  })

  test('só considera as salas exibidas', () => {
    expect(selecaoBateEmReserva(eventos, ['C'], h(10), h(12))).toBe(false)
  })
})
