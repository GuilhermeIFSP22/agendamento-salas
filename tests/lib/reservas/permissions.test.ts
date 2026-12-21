import { describe, expect, test } from 'vitest'
import { canCreateAt, canEditReserva } from '@/lib/reservas/permissions'

const now = new Date('2030-03-05T15:00:00Z')
const prof = { id: 'u1', role: 'profissional' as const, cliente_id: 'c1' }
const sec = { id: 'sec', role: 'secretaria' as const, cliente_id: null }
const admin = { id: 'adm', role: 'admin' as const, cliente_id: null }
const r = (o: Partial<{ criado_por: string; cliente_id: string | null; inicio: string; fim: string; status: string }> = {}) => ({
  criado_por: 'u1',
  cliente_id: null as string | null,
  inicio: '2030-03-05T16:00:00Z',
  fim: '2030-03-05T17:00:00Z',
  status: 'confirmada',
  ...o,
})
const passada = { inicio: '2030-03-05T12:00:00Z', fim: '2030-03-05T13:00:00Z' }

describe('canEditReserva', () => {
  test('profissional edita a própria reserva futura', () => {
    expect(canEditReserva(r({ cliente_id: 'c1' }), prof, now)).toBe(true)
  })
  test('profissional não edita reserva que criou mas foi passada para outro cliente', () => {
    expect(canEditReserva(r({ criado_por: 'u1', cliente_id: 'c2' }), prof, now)).toBe(false)
  })
  test('profissional edita a própria reserva em andamento', () => {
    expect(canEditReserva(r({ cliente_id: 'c1', inicio: '2030-03-05T14:00:00Z', fim: '2030-03-05T16:00:00Z' }), prof, now)).toBe(true)
  })
  test('profissional não edita a própria reserva encerrada', () => {
    expect(canEditReserva(r(passada), prof, now)).toBe(false)
  })
  test('profissional não edita reserva de outro usuário', () => {
    expect(canEditReserva(r({ criado_por: 'outro' }), prof, now)).toBe(false)
  })
  test('profissional edita reserva cujo cliente é ele, criada por outra pessoa', () => {
    expect(canEditReserva(r({ criado_por: 'sec', cliente_id: 'c1' }), prof, now)).toBe(true)
  })
  test('secretária edita reserva futura de outra pessoa', () => {
    expect(canEditReserva(r({ criado_por: 'outro' }), sec, now)).toBe(true)
  })
  test('secretária não edita reserva encerrada', () => {
    expect(canEditReserva(r({ criado_por: 'outro', ...passada }), sec, now)).toBe(false)
  })
  test('admin edita reserva encerrada de outro usuário', () => {
    expect(canEditReserva(r({ criado_por: 'outro', ...passada }), admin, now)).toBe(true)
  })
  test('ninguém edita reserva cancelada', () => {
    expect(canEditReserva(r({ status: 'cancelada' }), admin, now)).toBe(false)
  })
})

describe('canCreateAt', () => {
  test('profissional não cria no passado', () => {
    expect(canCreateAt(new Date('2030-03-05T12:00:00Z'), new Date('2030-03-05T13:00:00Z'), 'profissional', now)).toBe(false)
  })
  test('secretária não cria no passado', () => {
    expect(canCreateAt(new Date('2030-03-05T12:00:00Z'), new Date('2030-03-05T13:00:00Z'), 'secretaria', now)).toBe(false)
  })
  test('profissional cria no futuro', () => {
    expect(canCreateAt(new Date('2030-03-05T16:00:00Z'), new Date('2030-03-05T17:00:00Z'), 'profissional', now)).toBe(true)
  })
  test('admin cria no passado', () => {
    expect(canCreateAt(new Date('2030-03-05T12:00:00Z'), new Date('2030-03-05T13:00:00Z'), 'admin', now)).toBe(true)
  })
})
