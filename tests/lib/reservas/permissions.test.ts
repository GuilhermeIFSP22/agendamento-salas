import { describe, expect, test } from 'vitest'
import { canCreateAt, canEditReserva } from '@/lib/reservas/permissions'

const now = new Date('2030-03-05T15:00:00Z')
const basico = { id: 'u1', role: 'basic' as const }
const admin = { id: 'adm', role: 'admin' as const }
const r = (o: Partial<{ criado_por: string; inicio: string; fim: string; status: string }> = {}) => ({
  criado_por: 'u1',
  inicio: '2030-03-05T16:00:00Z',
  fim: '2030-03-05T17:00:00Z',
  status: 'confirmada',
  ...o,
})

describe('canEditReserva', () => {
  test('básico edita a própria reserva futura', () => {
    expect(canEditReserva(r(), basico, now)).toBe(true)
  })
  test('básico edita a própria reserva em andamento', () => {
    expect(canEditReserva(r({ inicio: '2030-03-05T14:00:00Z', fim: '2030-03-05T16:00:00Z' }), basico, now)).toBe(true)
  })
  test('básico não edita a própria reserva encerrada', () => {
    expect(canEditReserva(r({ inicio: '2030-03-05T12:00:00Z', fim: '2030-03-05T13:00:00Z' }), basico, now)).toBe(false)
  })
  test('básico não edita reserva de outro usuário', () => {
    expect(canEditReserva(r({ criado_por: 'outro' }), basico, now)).toBe(false)
  })
  test('admin edita reserva encerrada de outro usuário', () => {
    expect(canEditReserva(r({ criado_por: 'outro', fim: '2030-03-05T13:00:00Z', inicio: '2030-03-05T12:00:00Z' }), admin, now)).toBe(true)
  })
  test('ninguém edita reserva cancelada', () => {
    expect(canEditReserva(r({ status: 'cancelada' }), admin, now)).toBe(false)
  })
})

describe('canCreateAt', () => {
  test('básico não cria no passado', () => {
    expect(canCreateAt(new Date('2030-03-05T12:00:00Z'), new Date('2030-03-05T13:00:00Z'), 'basic', now)).toBe(false)
  })
  test('básico cria no futuro', () => {
    expect(canCreateAt(new Date('2030-03-05T16:00:00Z'), new Date('2030-03-05T17:00:00Z'), 'basic', now)).toBe(true)
  })
  test('admin cria no passado', () => {
    expect(canCreateAt(new Date('2030-03-05T12:00:00Z'), new Date('2030-03-05T13:00:00Z'), 'admin', now)).toBe(true)
  })
})
