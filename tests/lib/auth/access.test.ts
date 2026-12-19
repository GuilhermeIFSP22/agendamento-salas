import { describe, expect, test } from 'vitest'
import { canAccess } from '@/lib/auth/access'

describe('canAccess', () => {
  test('visitante é mandado ao login em rotas privadas', () => {
    expect(canAccess('/agenda', null)).toBe('login')
    expect(canAccess('/', null)).toBe('login')
    expect(canAccess('/dashboard', null)).toBe('login')
  })

  test('rotas públicas são liberadas para visitantes', () => {
    expect(canAccess('/login', null)).toBe('ok')
    expect(canAccess('/recuperar-senha', null)).toBe('ok')
    expect(canAccess('/nova-senha', null)).toBe('ok')
    expect(canAccess('/auth/callback', null)).toBe('ok')
  })

  test('básico não acessa dashboard nem admin', () => {
    expect(canAccess('/dashboard', 'basic')).toBe('forbidden')
    expect(canAccess('/admin/salas', 'basic')).toBe('forbidden')
    expect(canAccess('/admin', 'basic')).toBe('forbidden')
  })

  test('básico acessa a agenda', () => {
    expect(canAccess('/agenda', 'basic')).toBe('ok')
  })

  test('admin acessa tudo', () => {
    expect(canAccess('/dashboard', 'admin')).toBe('ok')
    expect(canAccess('/admin/usuarios', 'admin')).toBe('ok')
    expect(canAccess('/agenda', 'admin')).toBe('ok')
  })

  test('prefixo parecido não libera rota de admin', () => {
    expect(canAccess('/administrativo', 'basic')).toBe('ok')
    expect(canAccess('/dashboards-x', 'basic')).toBe('ok')
  })
})
