import { describe, expect, test } from 'vitest'
import { dataFimPorSessoes, gerarDatas, limiteFim, previaSerie } from '@/lib/series/datas'

describe('gerarDatas', () => {
  test('semanal: de 7 em 7 dias, incluindo o fim', () => {
    expect(gerarDatas('semanal', '2030-03-05', '2030-03-26').map((d) => d.data)).toEqual([
      '2030-03-05',
      '2030-03-12',
      '2030-03-19',
      '2030-03-26',
    ])
  })

  test('quinzenal: de 14 em 14 dias', () => {
    expect(gerarDatas('quinzenal', '2030-03-05', '2030-04-02').map((d) => d.data)).toEqual([
      '2030-03-05',
      '2030-03-19',
      '2030-04-02',
    ])
  })

  test('mensal: meses sem o dia ficam com existe=false e data no dia 1º', () => {
    const r = gerarDatas('mensal', '2030-01-31', '2030-04-30')
    expect(r.map((d) => d.existe)).toEqual([true, false, true, false])
    expect(r.map((d) => d.data)).toEqual(['2030-01-31', '2030-02-01', '2030-03-31', '2030-04-01'])
  })

  test('fim antes do início → vazio', () => {
    expect(gerarDatas('semanal', '2030-03-05', '2030-03-01')).toEqual([])
  })
})

describe('dataFimPorSessoes', () => {
  test('semanal, 12 sessões', () => {
    expect(dataFimPorSessoes('semanal', '2030-03-05', 12)).toBe('2030-05-21')
  })

  test('quinzenal, 3 sessões', () => {
    expect(dataFimPorSessoes('quinzenal', '2030-03-05', 3)).toBe('2030-04-02')
  })

  test('mensal: meses sem o dia não contam', () => {
    // 31/01, (fev não), 31/03, (abr não), 31/05
    expect(dataFimPorSessoes('mensal', '2030-01-31', 3)).toBe('2030-05-31')
  })

  test('1 sessão = a própria data de início', () => {
    expect(dataFimPorSessoes('semanal', '2030-03-05', 1)).toBe('2030-03-05')
  })
})

describe('limiteFim', () => {
  test('início + 6 meses', () => {
    expect(limiteFim('2030-03-05')).toBe('2030-09-05')
  })

  test('sem o dia no mês final, usa o último dia (como o Postgres)', () => {
    expect(limiteFim('2030-08-31')).toBe('2031-02-28')
  })
})

describe('previaSerie', () => {
  test('semanal', () => {
    expect(previaSerie('semanal', '2030-03-05', '2030-03-26', '10:00', '11:00')).toBe(
      '4 sessões · terças, 10:00–11:00 · de 05/03 a 26/03',
    )
  })

  test('quinzenal', () => {
    expect(previaSerie('quinzenal', '2030-03-05', '2030-04-02', '10:00', '11:00')).toBe(
      '3 sessões · a cada 2 semanas, terças, 10:00–11:00 · de 05/03 a 02/04',
    )
  })

  test('mensal conta só os meses que têm o dia', () => {
    expect(previaSerie('mensal', '2030-01-31', '2030-04-30', '10:00', '11:00')).toBe(
      '2 sessões · todo dia 31, 10:00–11:00 · de 31/01 a 31/03',
    )
  })

  test('uma sessão no singular', () => {
    expect(previaSerie('semanal', '2030-03-05', '2030-03-05', '10:00', '11:00')).toBe(
      '1 sessão · terças, 10:00–11:00 · de 05/03 a 05/03',
    )
  })
})
