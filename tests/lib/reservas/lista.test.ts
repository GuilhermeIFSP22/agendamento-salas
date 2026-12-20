import { describe, expect, test } from 'vitest'
import { agruparPorDia } from '@/lib/reservas/lista'

const ev = (id: string, ini: [number, number, number, number], fimH: number) => ({
  id,
  start: new Date(2030, ini[0], ini[1], ini[2], ini[3]),
  end: new Date(2030, ini[0], ini[1], fimH, 0),
})

describe('agruparPorDia', () => {
  test('agrupa por dia em ordem e ordena por horário dentro do dia', () => {
    const grupos = agruparPorDia([ev('c', [2, 6, 9, 0], 10), ev('a', [2, 5, 14, 0], 15), ev('b', [2, 5, 8, 30], 9)])
    expect(grupos.map((g) => [g.dia, g.eventos.map((e) => e.id)])).toEqual([
      ['2030-03-05', ['b', 'a']],
      ['2030-03-06', ['c']],
    ])
  })

  test('lista vazia', () => {
    expect(agruparPorDia([])).toEqual([])
  })
})
