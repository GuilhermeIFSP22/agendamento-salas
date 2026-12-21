import { beforeEach, describe, expect, test } from 'vitest'
import type { PGlite } from '@electric-sql/pglite'
import { as, createDb, createProfissional, createSala, createUser } from './harness'

let db: PGlite
let admin: string
let hoje: string

const dia = async (delta: number) =>
  (await db.query<{ d: string }>(`select ($1::date + $2::int)::text as d`, [hoje, delta])).rows[0].d
const q = async <T>(sql: string, params: unknown[] = [], user: string | null = admin) =>
  (await as(db, user, (tx) => tx.query<T>(sql, params))).rows
const mensalKpi = async (de: string, ate: string) =>
  (await q<{ faturamento_mensal: string; salas_sem_valor: number }>(`select * from financeiro_kpis($1, $2, null)`, [de, ate]))[0]
const salaDesde = async (nome: string, categoria: string, desde: string) => createSala(db, nome, { categoria, ativa_desde: desde })
const valorMensal = (sala: string, desde: string, valor: number, user: string | null = null) =>
  q(`insert into salas_valores_mensais (sala_id, vigente_desde, valor) values ($1, $2, $3)`, [sala, desde, valor], user)

beforeEach(async () => {
  db = await createDb()
  admin = await createUser(db, { nome: 'Admin', role: 'admin' })
  hoje = (await db.query<{ d: string }>(`select ((now() at time zone 'America/Sao_Paulo')::date)::text as d`)).rows[0].d
})

describe('categoria com histórico', () => {
  test('Sublocatário → Locatário não cobra aluguel nos dias anteriores à mudança', async () => {
    const s = await salaDesde('S', 'sublocatario', await dia(-30))
    await valorMensal(s, await dia(-30), 3000)
    await q(`update salas set categoria = 'locatario' where id = $1`, [s])
    const antes = await mensalKpi(await dia(-30), await dia(-1))
    expect(Number(antes.faturamento_mensal)).toBe(0)
    expect(antes.salas_sem_valor).toBe(0)
    expect(Number((await mensalKpi(hoje, hoje)).faturamento_mensal)).toBeGreaterThan(0)
  })

  test('Locatário → Sublocatário mantém o aluguel dos dias anteriores', async () => {
    const s = await salaDesde('L', 'locatario', await dia(-30))
    await valorMensal(s, await dia(-30), 3000)
    await q(`update salas set categoria = 'sublocatario' where id = $1`, [s])
    expect(Number((await mensalKpi(await dia(-30), await dia(-1))).faturamento_mensal)).toBeGreaterThan(0)
    expect(Number((await mensalKpi(hoje, hoje)).faturamento_mensal)).toBe(0)
  })

  test('só admin lê o histórico de categorias', async () => {
    await createSala(db, 'X')
    const p = await createProfissional(db, { nome: 'P', salas: [] })
    expect(await q(`select * from salas_categorias`, [], p.id)).toHaveLength(0)
    expect((await q(`select * from salas_categorias`)).length).toBeGreaterThan(0)
  })
})

describe('valores mensais não mudam o passado', () => {
  test('não exclui valor em vigor', async () => {
    const s = await salaDesde('L', 'locatario', await dia(-30))
    await valorMensal(s, await dia(-10), 3000)
    await expect(q(`delete from salas_valores_mensais where sala_id = $1`, [s])).rejects.toMatchObject({ message: 'VALOR_EM_VIGOR' })
  })

  test('exclui valor futuro', async () => {
    const s = await salaDesde('L', 'locatario', await dia(-30))
    await valorMensal(s, await dia(-10), 3000)
    await valorMensal(s, await dia(10), 3300, admin)
    await q(`delete from salas_valores_mensais where sala_id = $1 and vigente_desde = $2`, [s, await dia(10)])
    expect(await q(`select * from salas_valores_mensais where sala_id = $1`, [s])).toHaveLength(1)
  })

  test('não altera valor em vigor', async () => {
    const s = await salaDesde('L', 'locatario', await dia(-30))
    await valorMensal(s, await dia(-10), 3000)
    await expect(
      q(`update salas_valores_mensais set valor = 1 where sala_id = $1`, [s]),
    ).rejects.toMatchObject({ message: 'VALOR_PASSADO' })
  })

  test('não cria nova versão no passado quando já há valor, mas cria a partir de hoje', async () => {
    const s = await salaDesde('L', 'locatario', await dia(-30))
    await valorMensal(s, await dia(-10), 3000)
    await expect(valorMensal(s, await dia(-5), 3300, admin)).rejects.toMatchObject({ message: 'VALOR_PASSADO' })
    await valorMensal(s, hoje, 3300, admin)
    expect(await q(`select * from salas_valores_mensais where sala_id = $1`, [s])).toHaveLength(2)
  })

  test('primeiro valor pode começar no passado', async () => {
    const s = await salaDesde('L', 'locatario', await dia(-30))
    await valorMensal(s, await dia(-30), 3000, admin)
    expect(Number((await mensalKpi(await dia(-30), await dia(-1))).faturamento_mensal)).toBeGreaterThan(0)
  })
})

describe('acesso com histórico', () => {
  test('retirar o acesso mantém a divisão do aluguel no passado', async () => {
    const s = await salaDesde('L', 'locatario', await dia(-30))
    await valorMensal(s, await dia(-30), 3000)
    const a = await createProfissional(db, { nome: 'A', salas: [s] })
    const b = await createProfissional(db, { nome: 'B', salas: [s] })
    await db.query(`update clientes_salas_historico set de = $1`, [await dia(-30)])
    const ranking = async (de: string, ate: string) =>
      Object.fromEntries(
        (await q<{ nome: string; valor: string }>(`select nome, valor from ranking_clientes($1, $2, null, 10)`, [de, ate])).map((r) => [
          r.nome,
          Number(r.valor),
        ]),
      )
    const passado = [await dia(-30), await dia(-1)] as const
    const antes = await ranking(...passado)
    expect(antes.A).toBeGreaterThan(0)
    expect(antes.A).toBe(antes.B)

    await q(`delete from clientes_salas where cliente_id = $1`, [b.clienteId])
    expect(await ranking(...passado)).toEqual(antes)
    const hojeRank = await ranking(hoje, hoje)
    expect(hojeRank.B).toBeUndefined()
    expect(hojeRank.A).toBeGreaterThan(0)
    expect(a.clienteId).toBeTruthy()
  })

  test('liberar a sala hoje não dá parte do aluguel passado', async () => {
    const s = await salaDesde('L', 'locatario', await dia(-30))
    await valorMensal(s, await dia(-30), 3000)
    await createProfissional(db, { nome: 'Novo', salas: [s] })
    expect(await q(`select * from ranking_clientes($1, $2, null, 10)`, [await dia(-30), await dia(-1)])).toHaveLength(0)
  })

  test('só admin lê o histórico de acesso', async () => {
    const s = await createSala(db, 'L')
    const p = await createProfissional(db, { nome: 'P', salas: [s] })
    expect(await q(`select * from clientes_salas_historico`, [], p.id)).toHaveLength(0)
    expect(await q(`select * from clientes_salas_historico`)).toHaveLength(1)
  })
})

describe('ranking_clientes', () => {
  test.each(['secretaria', 'profissional'] as const)('recusa %s', async (role) => {
    const u = await createUser(db, { nome: 'U', role })
    await expect(q(`select * from ranking_clientes($1, $2, null, 10)`, [hoje, hoje], u)).rejects.toMatchObject({
      message: 'SOMENTE_ADMIN',
    })
  })
})
