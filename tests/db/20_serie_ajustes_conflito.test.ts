import { beforeEach, describe, expect, test } from 'vitest'
import type { PGlite } from '@electric-sql/pglite'
import { as, createDb, createSala, createUser } from './harness'

// criar_serie com p_ajustes: datas ocupadas vão para outra sala ou outro horário e continuam na série.
let db: PGlite
let admin: string
let salaA: string
let salaB: string

const q = async <T>(user: string | null, sql: string, params: unknown[] = []) =>
  (await as(db, user, (tx) => tx.query<T>(sql, params))).rows

beforeEach(async () => {
  db = await createDb()
  admin = await createUser(db, { nome: 'Admin', role: 'admin' })
  salaA = await createSala(db, 'A')
  salaB = await createSala(db, 'B')
  // Ocupa a sala A no dia 12/03 das 10 às 11.
  await q(admin, `insert into reservas (sala_id, criado_por, titulo, inicio, fim)
                  values ($1, $2, 'Outra', '2030-03-12 10:00-03', '2030-03-12 11:00-03')`, [salaA, admin])
})

const criarSerie = (ajustes: unknown) =>
  q<{ r: { serie_id: string; criadas: unknown[]; puladas: { data: string; motivo: string }[] } }>(
    admin,
    `select criar_serie(p_sala => $1, p_cliente => null, p_titulo => 'Sessão', p_observacoes => null,
                        p_frequencia => 'semanal', p_data_inicio => '2030-03-05', p_data_fim => '2030-03-19',
                        p_hora_inicio => '10:00', p_hora_fim => '11:00', p_ajustes => $2::jsonb) as r`,
    [salaA, ajustes === null ? null : JSON.stringify(ajustes)],
  )

const sessoes = (serie: string) =>
  q<{ sala_id: string; ini: string; fim: string; serie_ordem: number }>(
    admin,
    `select sala_id, to_char(inicio at time zone 'America/Sao_Paulo', 'YYYY-MM-DD HH24:MI') as ini,
            to_char(fim at time zone 'America/Sao_Paulo', 'HH24:MI') as fim, serie_ordem
     from reservas where serie_id = $1 order by serie_ordem`,
    [serie],
  )

describe('criar_serie com ajustes', () => {
  test('sem ajustes, a data ocupada fica de fora', async () => {
    const [{ r }] = await criarSerie(null)
    expect(r.puladas).toEqual([{ data: '2030-03-12', motivo: 'ocupado' }])
    expect(await sessoes(r.serie_id)).toHaveLength(2)
  })

  test('data ocupada vai para outra sala e continua na série', async () => {
    const [{ r }] = await criarSerie([{ data: '2030-03-12', sala_id: salaB }])
    expect(r.puladas).toEqual([])
    const s = await sessoes(r.serie_id)
    expect(s.map((x) => [x.sala_id, x.ini, x.serie_ordem])).toEqual([
      [salaA, '2030-03-05 10:00', 1],
      [salaB, '2030-03-12 10:00', 2],
      [salaA, '2030-03-19 10:00', 3],
    ])
  })

  test('data ocupada muda só de horário', async () => {
    const [{ r }] = await criarSerie([{ data: '2030-03-12', hora_inicio: '11:00', hora_fim: '12:00' }])
    expect(r.puladas).toEqual([])
    const s = await sessoes(r.serie_id)
    expect(s.map((x) => `${x.ini}-${x.fim}`)).toEqual(['2030-03-05 10:00-11:00', '2030-03-12 11:00-12:00', '2030-03-19 10:00-11:00'])
  })

  test('ajuste que ainda conflita volta como pulada', async () => {
    const [{ r }] = await criarSerie([{ data: '2030-03-12', hora_inicio: '10:30', hora_fim: '11:30' }])
    expect(r.puladas).toEqual([{ data: '2030-03-12', motivo: 'ocupado' }])
  })

  test('ajustes fora do formato de lista são recusados', async () => {
    await expect(criarSerie({ data: '2030-03-12' })).rejects.toMatchObject({ message: 'SERIE_REGRA_INVALIDA' })
  })
})
