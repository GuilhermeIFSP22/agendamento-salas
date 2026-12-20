import { afterEach, describe, expect, test } from 'vitest'
import { demoCredentials, isDemoMode, outroPerfil } from '@/lib/demo'

const original = { ...process.env }
afterEach(() => {
  process.env = { ...original }
})

describe('modo demonstração', () => {
  test('só liga com DEMO_MODE=true', () => {
    delete process.env.DEMO_MODE
    expect(isDemoMode()).toBe(false)
    process.env.DEMO_MODE = 'false'
    expect(isDemoMode()).toBe(false)
    process.env.DEMO_MODE = 'true'
    expect(isDemoMode()).toBe(true)
  })

  test('também liga com NEXT_PUBLIC_DEMO_MODE=true (embutida no build, funciona no runtime Edge)', () => {
    delete process.env.DEMO_MODE
    process.env.NEXT_PUBLIC_DEMO_MODE = 'true'
    expect(isDemoMode()).toBe(true)
    process.env.NEXT_PUBLIC_DEMO_MODE = 'false'
    expect(isDemoMode()).toBe(false)
  })

  test('credenciais dos usuários de teste do seed', () => {
    delete process.env.DEMO_PASSWORD
    expect(demoCredentials('admin')).toEqual({ email: 'admin@teste.local', password: 'senha123' })
    expect(demoCredentials('basic')).toEqual({ email: 'basico@teste.local', password: 'senha123' })
  })

  test('senha pode vir do ambiente', () => {
    process.env.DEMO_PASSWORD = 'outra'
    expect(demoCredentials('admin').password).toBe('outra')
  })

  test('alternância entre perfis', () => {
    expect(outroPerfil('admin')).toBe('basic')
    expect(outroPerfil('basic')).toBe('admin')
  })
})
