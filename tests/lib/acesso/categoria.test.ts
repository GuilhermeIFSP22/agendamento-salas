import { describe, expect, test } from 'vitest'
import { agruparPorCategoria, categoriaDoCliente } from '@/lib/acesso/categoria'

const salas = [
  { id: 'a', categoria: 'locatario' as const },
  { id: 'b', categoria: 'sublocatario' as const },
  { id: 'c', categoria: 'locatario' as const },
  { id: 'd', categoria: 'sublocatario' as const },
]

describe('categoriaDoCliente', () => {
  test('sem salas → null', () => {
    expect(categoriaDoCliente([], salas)).toBeNull()
  })
  test('só locatario', () => {
    expect(categoriaDoCliente(['a', 'c'], salas)).toBe('locatario')
  })
  test('só sublocatario', () => {
    expect(categoriaDoCliente(['b'], salas)).toBe('sublocatario')
  })
  test('as duas → misto', () => {
    expect(categoriaDoCliente(['a', 'b'], salas)).toBe('misto')
  })
  test('ignora salas desconhecidas', () => {
    expect(categoriaDoCliente(['zzz'], salas)).toBeNull()
  })
})

describe('agruparPorCategoria', () => {
  test('separa e preserva a ordem', () => {
    const g = agruparPorCategoria(salas)
    expect(g.locatario.map((s) => s.id)).toEqual(['a', 'c'])
    expect(g.sublocatario.map((s) => s.id)).toEqual(['b', 'd'])
  })
})
