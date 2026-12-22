import { beforeEach, describe, expect, test } from 'vitest'
import type { PGlite } from '@electric-sql/pglite'
import { as, createDb, createSala, createUser } from './harness'

let db: PGlite
let admin: string
let sub: string

type Resultado = {
  serie_id: string
  criadas: { data: string; reserva_id: string }[]
  puladas: { data: string; motivo: string }[]
}

type Regra = {
  frequencia: string
  data_inicio: string
  data_fim: string
  intervalo?: number | null
  unidade?: string | null
  dias_semana?: number[] | null
}

const criar = async (a: Regra): Promise<Resultado> => {
  const { rows } = await as(db, admin, (tx) =>
    tx.query<{ r: Resultado }>(
      `select criar_serie($1, null, 'Sessão', null, $2, $3, $4, '10:00', '11:00',
                          p_intervalo => $5, p_unidade => $6, p_dias_semana => $7) as r`,
      [sub, a.frequencia, a.data_inicio, a.data_fim, a.intervalo ?? 1, a.unidade ?? null, a.dias_semana ?? null],
    ),
  )
  return rows[0].r
}

const datas = (r: Resultado) => r.criadas.map((c) => c.data)

const ordens = async (serie: string) =>
  (await db.query<{ serie_ordem: number }>(`select serie_ordem from reservas where serie_id = $1 order by inicio`, [serie])).rows.map(
    (x) => x.serie_ordem,
  )

const abrirTodoDia = () =>
  db.query(`insert into horarios_funcionamento (vigente_desde, horarios) values ('2021-01-01', $1)`, [
    JSON.stringify(Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [String(d), ['00:00', '23:30']]))),
  ])

beforeEach(async () => {
  db = await createDb()
  admin = await createUser(db, { nome: 'Admin', role: 'admin' })
  sub = await createSala(db, 'Sub', { categoria: 'sublocatario' })
})

describe('criar_serie: diária', () => {
  test('gera só os dias de funcionamento; fins de semana não entram nem como pulados', async () => {
    const r = await criar({ frequencia: 'diaria', data_inicio: '2030-03-05', data_fim: '2030-03-11' })
    expect(datas(r)).toEqual(['2030-03-05', '2030-03-06', '2030-03-07', '2030-03-08', '2030-03-11'])
    expect(r.puladas).toEqual([])
    expect(await ordens(r.serie_id)).toEqual([1, 2, 3, 4, 5])
  })

  test('fechamento num dia de funcionamento vira pulada fechado', async () => {
    await db.query(`insert into fechamentos (data, motivo) values ('2030-03-06', 'Feriado')`)
    const r = await criar({ frequencia: 'diaria', data_inicio: '2030-03-05', data_fim: '2030-03-11' })
    expect(datas(r)).toEqual(['2030-03-05', '2030-03-07', '2030-03-08', '2030-03-11'])
    expect(r.puladas).toEqual([{ data: '2030-03-06', motivo: 'fechado' }])
    expect(await ordens(r.serie_id)).toEqual([1, 3, 4, 5])
  })
})

describe('criar_serie: anual', () => {
  test('29/02 em ano não bissexto vira dia_inexistente no dia 1 do mês', async () => {
    const r = await criar({ frequencia: 'anual', data_inicio: '2028-02-29', data_fim: '2029-02-28' })
    expect(datas(r)).toEqual(['2028-02-29'])
    expect(r.puladas).toEqual([{ data: '2029-02-01', motivo: 'dia_inexistente' }])
  })

  test('mesmo dia e mês a cada ano', async () => {
    const r = await criar({ frequencia: 'anual', data_inicio: '2030-03-05', data_fim: '2031-03-05' })
    expect(datas(r)).toEqual(['2030-03-05', '2031-03-05'])
    expect(r.puladas).toEqual([])
  })
})

describe('criar_serie: personalizada', () => {
  test('a cada 1 semana às segundas e quartas', async () => {
    const r = await criar({
      frequencia: 'personalizada',
      data_inicio: '2030-03-04',
      data_fim: '2030-03-13',
      intervalo: 1,
      unidade: 'semana',
      dias_semana: [3, 1],
    })
    expect(datas(r)).toEqual(['2030-03-04', '2030-03-06', '2030-03-11', '2030-03-13'])
    const serie = (
      await db.query<{ frequencia: string; intervalo: number; unidade: string; dias_semana: number[] }>(
        `select frequencia, intervalo, unidade, dias_semana from series where id = $1`,
        [r.serie_id],
      )
    ).rows[0]
    expect(serie).toEqual({ frequencia: 'personalizada', intervalo: 1, unidade: 'semana', dias_semana: [1, 3] })
  })

  test('a cada 3 semanas às terças', async () => {
    const r = await criar({
      frequencia: 'personalizada',
      data_inicio: '2030-03-05',
      data_fim: '2030-04-30',
      intervalo: 3,
      unidade: 'semana',
      dias_semana: [2],
    })
    expect(datas(r)).toEqual(['2030-03-05', '2030-03-26', '2030-04-16'])
  })

  test('semana: dias antes de data_inicio na 1ª semana são ignorados; domingo é o fim da semana', async () => {
    await abrirTodoDia()
    // 2030-03-06 é quarta: a segunda 03-04 fica de fora; o domingo 03-10 pertence à mesma semana.
    const r = await criar({
      frequencia: 'personalizada',
      data_inicio: '2030-03-06',
      data_fim: '2030-03-18',
      intervalo: 1,
      unidade: 'semana',
      dias_semana: [0, 1],
    })
    expect(datas(r)).toEqual(['2030-03-10', '2030-03-11', '2030-03-17', '2030-03-18'])
  })

  test('a cada 2 dias, sem filtro de funcionamento: domingo vira fora_do_horario', async () => {
    const r = await criar({
      frequencia: 'personalizada',
      data_inicio: '2030-03-04',
      data_fim: '2030-03-10',
      intervalo: 2,
      unidade: 'dia',
    })
    expect(datas(r)).toEqual(['2030-03-04', '2030-03-06', '2030-03-08'])
    expect(r.puladas).toEqual([{ data: '2030-03-10', motivo: 'fora_do_horario' }])
    expect(await ordens(r.serie_id)).toEqual([1, 2, 3])
  })

  test('a cada 2 meses no mesmo dia', async () => {
    await abrirTodoDia()
    const r = await criar({
      frequencia: 'personalizada',
      data_inicio: '2030-01-31',
      data_fim: '2030-07-31',
      intervalo: 2,
      unidade: 'mes',
    })
    expect(datas(r)).toEqual(['2030-01-31', '2030-03-31', '2030-05-31', '2030-07-31'])
    expect(r.puladas).toEqual([])
  })

  test('a cada 1 mês: mês sem o dia vira dia_inexistente', async () => {
    await abrirTodoDia()
    const r = await criar({
      frequencia: 'personalizada',
      data_inicio: '2030-01-31',
      data_fim: '2030-03-31',
      intervalo: 1,
      unidade: 'mes',
    })
    expect(datas(r)).toEqual(['2030-01-31', '2030-03-31'])
    expect(r.puladas).toEqual([{ data: '2030-02-01', motivo: 'dia_inexistente' }])
  })

  test.each([
    ['sem unidade', { unidade: null }],
    ['semana sem dias', { unidade: 'semana', dias_semana: null }],
    ['semana com lista vazia', { unidade: 'semana', dias_semana: [] }],
    ['dia da semana fora de 0..6', { unidade: 'semana', dias_semana: [7] }],
    ['intervalo 0', { unidade: 'dia', intervalo: 0 }],
    ['intervalo 53', { unidade: 'dia', intervalo: 53 }],
    ['unidade desconhecida', { unidade: 'ano' }],
  ])('SERIE_REGRA_INVALIDA: %s', async (_, extra) => {
    await expect(
      criar({ frequencia: 'personalizada', data_inicio: '2030-03-04', data_fim: '2030-03-20', ...extra }),
    ).rejects.toMatchObject({ message: 'SERIE_REGRA_INVALIDA', code: 'P0001' })
    expect(Number((await db.query<{ n: number }>(`select count(*)::int as n from series`)).rows[0].n)).toBe(0)
  })

  test('SERIE_REGRA_INVALIDA: frequência desconhecida', async () => {
    await expect(criar({ frequencia: 'bimestral', data_inicio: '2030-03-04', data_fim: '2030-03-20' })).rejects.toMatchObject({
      message: 'SERIE_REGRA_INVALIDA',
      code: 'P0001',
    })
  })
})

describe('criar_serie: limite e compatibilidade', () => {
  test('série de 12 meses é aceita; 12 meses + 1 dia é recusada (23514)', async () => {
    const r = await criar({ frequencia: 'semanal', data_inicio: '2030-03-05', data_fim: '2031-03-05' })
    expect(r.criadas.length).toBeGreaterThan(50)
    await expect(criar({ frequencia: 'semanal', data_inicio: '2030-03-05', data_fim: '2031-03-06' })).rejects.toMatchObject({
      code: '23514',
    })
  })

  test('chamada antiga (sem os parâmetros novos) continua funcionando', async () => {
    const { rows } = await as(db, admin, (tx) =>
      tx.query<{ r: Resultado }>(
        `select criar_serie($1, null, 'Sessão', null, 'semanal', '2030-03-05', '2030-03-19', '10:00', '11:00') as r`,
        [sub],
      ),
    )
    expect(datas(rows[0].r)).toEqual(['2030-03-05', '2030-03-12', '2030-03-19'])
    const serie = (
      await db.query<{ intervalo: number; unidade: string | null; dias_semana: number[] | null }>(
        `select intervalo, unidade, dias_semana from series where id = $1`,
        [rows[0].r.serie_id],
      )
    ).rows[0]
    expect(serie).toEqual({ intervalo: 1, unidade: null, dias_semana: null })
  })

  test('uma única assinatura de criar_serie, executável por authenticated e não por anon', async () => {
    const { rows } = await db.query<{ args: string; auth: boolean; anon: boolean }>(
      `select pg_get_function_identity_arguments(p.oid) as args,
              has_function_privilege('authenticated', p.oid, 'execute') as auth,
              has_function_privilege('anon', p.oid, 'execute') as anon
         from pg_proc p where p.proname = 'criar_serie'`,
    )
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ auth: true, anon: false })
    expect(rows[0].args).toContain('p_dias_semana integer[]')
  })
})
