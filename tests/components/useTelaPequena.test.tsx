// @vitest-environment jsdom
import { afterEach, expect, test, vi } from 'vitest'
import { act, cleanup, renderHook } from '@testing-library/react'
import { useTelaPequena } from '@/lib/use-tela-pequena'

afterEach(cleanup)

function mockMatchMedia(inicial: boolean) {
  const ouvintes = new Set<() => void>()
  const mql = {
    matches: inicial,
    addEventListener: (_: string, cb: () => void) => ouvintes.add(cb),
    removeEventListener: (_: string, cb: () => void) => ouvintes.delete(cb),
  }
  vi.stubGlobal('matchMedia', vi.fn(() => mql))
  return (novo: boolean) => {
    mql.matches = novo
    ouvintes.forEach((cb) => cb())
  }
}

test('reflete a largura da tela e reage a mudanças', () => {
  const mudar = mockMatchMedia(true)
  const { result } = renderHook(() => useTelaPequena())
  expect(result.current).toBe(true)
  act(() => mudar(false))
  expect(result.current).toBe(false)
})
