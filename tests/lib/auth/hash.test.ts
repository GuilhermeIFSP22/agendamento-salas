import { describe, expect, test } from 'vitest'
import { parseHashSession, destinoSeguro } from '@/lib/auth/hash'
import { canAccess } from '@/lib/auth/access'

describe('parseHashSession', () => {
  test('extrai tokens do link de convite', () => {
    expect(parseHashSession('#access_token=abc&expires_in=3600&refresh_token=def&token_type=bearer&type=invite')).toEqual({
      ok: true,
      access_token: 'abc',
      refresh_token: 'def',
      type: 'invite',
    })
  })

  test('erro do Supabase (link expirado) vira mensagem', () => {
    expect(parseHashSession('#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired')).toEqual({
      ok: false,
      error: 'Este link é inválido ou expirou. Peça um novo convite ou redefina sua senha.',
    })
  })

  test('hash vazio ou incompleto', () => {
    expect(parseHashSession('')).toEqual({ ok: false, error: 'Link inválido.' })
    expect(parseHashSession('#access_token=abc')).toEqual({ ok: false, error: 'Link inválido.' })
  })
})

describe('destinoSeguro', () => {
  test('aceita caminhos internos e recusa externos', () => {
    expect(destinoSeguro('/nova-senha')).toBe('/nova-senha')
    expect(destinoSeguro('//evil.com')).toBe('/agenda')
    expect(destinoSeguro('https://evil.com')).toBe('/agenda')
    expect(destinoSeguro(null)).toBe('/agenda')
  })
})

test('página de confirmação é pública', () => {
  expect(canAccess('/auth/confirmar', null)).toBe('ok')
})
