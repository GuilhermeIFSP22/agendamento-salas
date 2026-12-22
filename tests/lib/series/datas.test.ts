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
  test('início + 12 meses', () => {
    expect(limiteFim('2030-03-05')).toBe('2031-03-05')
  })

  test('sem o dia no mês final, usa o último dia (como o Postgres)', () => {
    expect(limiteFim('2028-02-29')).toBe('2029-02-28')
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

// Revisão 2: novas opções (mesmos casos dos testes do banco).
const segASex = (d: string) => {
  const dow = new Date(d + 'T00:00:00Z').getUTCDay()
  return dow >= 1 && dow <= 5
}
const datas = (r: ReturnType<typeof gerarDatas>) => r.filter((d) => d.existe).map((d) => d.data)

describe('novas opções', () => {
  test('diária só nos dias de funcionamento', () => {
    expect(datas(gerarDatas({ frequencia: 'diaria' }, '2030-03-05', '2030-03-11', segASex))).toEqual([
      '2030-03-05', '2030-03-06', '2030-03-07', '2030-03-08', '2030-03-11',
    ])
  })

  test('anual: 29/02 inexistente no ano seguinte', () => {
    const r = gerarDatas({ frequencia: 'anual' }, '2028-02-29', '2029-02-28')
    expect(r).toEqual([
      { data: '2028-02-29', existe: true },
      { data: '2029-02-01', existe: false },
    ])
  })

  test('personalizada semanal a cada 1 semana, segundas e quartas', () => {
    expect(datas(gerarDatas({ frequencia: 'personalizada', intervalo: 1, unidade: 'semana', dias_semana: [1, 3] }, '2030-03-04', '2030-03-13'))).toEqual([
      '2030-03-04', '2030-03-06', '2030-03-11', '2030-03-13',
    ])
  })

  test('personalizada a cada 3 semanas às terças', () => {
    expect(datas(gerarDatas({ frequencia: 'personalizada', intervalo: 3, unidade: 'semana', dias_semana: [2] }, '2030-03-05', '2030-04-30'))).toEqual([
      '2030-03-05', '2030-03-26', '2030-04-16',
    ])
  })

  test('personalizada semanal ignora dias antes do início', () => {
    expect(datas(gerarDatas({ frequencia: 'personalizada', intervalo: 1, unidade: 'semana', dias_semana: [1, 3] }, '2030-03-05', '2030-03-11'))).toEqual([
      '2030-03-06', '2030-03-11',
    ])
  })

  test('personalizada a cada 2 dias e a cada 2 meses', () => {
    expect(datas(gerarDatas({ frequencia: 'personalizada', intervalo: 2, unidade: 'dia' }, '2030-03-04', '2030-03-10'))).toEqual([
      '2030-03-04', '2030-03-06', '2030-03-08', '2030-03-10',
    ])
    expect(datas(gerarDatas({ frequencia: 'personalizada', intervalo: 2, unidade: 'mes' }, '2030-01-31', '2030-07-31'))).toEqual([
      '2030-01-31', '2030-03-31', '2030-05-31', '2030-07-31',
    ])
  })

  test('dataFimPorSessoes com diária pula fins de semana', () => {
    expect(dataFimPorSessoes({ frequencia: 'diaria' }, '2030-03-05', 5, segASex)).toBe('2030-03-11')
  })

  test('prévias das novas opções', () => {
    expect(previaSerie({ frequencia: 'diaria' }, '2030-03-05', '2030-03-11', '10:00', '11:00', segASex)).toBe(
      '5 sessões · todos os dias de funcionamento, 10:00–11:00 · de 05/03 a 11/03',
    )
    expect(previaSerie({ frequencia: 'anual' }, '2030-03-05', '2031-03-05', '10:00', '11:00')).toBe(
      '2 sessões · todo ano em 05/03, 10:00–11:00 · de 05/03 a 05/03',
    )
    expect(previaSerie({ frequencia: 'personalizada', intervalo: 1, unidade: 'semana', dias_semana: [1, 3] }, '2030-03-04', '2030-03-13', '10:00', '11:00')).toBe(
      '4 sessões · toda semana, segundas e quartas, 10:00–11:00 · de 04/03 a 13/03',
    )
    expect(previaSerie({ frequencia: 'personalizada', intervalo: 3, unidade: 'semana', dias_semana: [2] }, '2030-03-05', '2030-04-30', '10:00', '11:00')).toBe(
      '3 sessões · a cada 3 semanas, terças, 10:00–11:00 · de 05/03 a 16/04',
    )
    expect(previaSerie({ frequencia: 'personalizada', intervalo: 2, unidade: 'dia' }, '2030-03-04', '2030-03-10', '10:00', '11:00')).toBe(
      '4 sessões · a cada 2 dias, 10:00–11:00 · de 04/03 a 10/03',
    )
  })
})
