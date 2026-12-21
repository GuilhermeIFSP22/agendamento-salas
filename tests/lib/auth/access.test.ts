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
    expect(canAccess('/solicitar-acesso', null)).toBe('ok')
  })

  test('profissional não acessa dashboard nem admin', () => {
    expect(canAccess('/dashboard', 'profissional')).toBe('forbidden')
    expect(canAccess('/admin/salas', 'profissional')).toBe('forbidden')
    expect(canAccess('/admin', 'profissional')).toBe('forbidden')
  })

  test('profissional acessa a agenda', () => {
    expect(canAccess('/agenda', 'profissional')).toBe('ok')
  })

  test('secretária não acessa dashboard nem admin, mas acessa a agenda', () => {
    expect(canAccess('/dashboard', 'secretaria')).toBe('forbidden')
    expect(canAccess('/admin/clientes', 'secretaria')).toBe('forbidden')
    expect(canAccess('/agenda', 'secretaria')).toBe('ok')
  })

  test('admin acessa tudo', () => {
    expect(canAccess('/dashboard', 'admin')).toBe('ok')
    expect(canAccess('/admin/usuarios', 'admin')).toBe('ok')
    expect(canAccess('/agenda', 'admin')).toBe('ok')
  })

  test('aba Cancelamentos é de todos os perfis logados', () => {
    expect(canAccess('/cancelamentos', null)).toBe('login')
    for (const role of ['admin', 'secretaria', 'profissional'] as const) expect(canAccess('/cancelamentos', role)).toBe('ok')
  })

  test('prefixo parecido não libera rota de admin', () => {
    expect(canAccess('/administrativo', 'profissional')).toBe('ok')
    expect(canAccess('/dashboards-x', 'profissional')).toBe('ok')
  })
})
