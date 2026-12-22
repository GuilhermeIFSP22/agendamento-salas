import { beforeEach, describe, expect, test } from 'vitest'
import type { PGlite } from '@electric-sql/pglite'
import { as, createDb, createProfissional, createSala, createUser } from './harness'

// Nome do paciente (texto livre) nas reservas e séries; não aparece nos blocos "Ocupado".
let db: PGlite
let admin: string
let sala: string
let prof: { id: string; clienteId: string }
let outro: { id: string; clienteId: string }

const q = async <T>(user: string | null, sql: string, params: unknown[] = []) =>
  (await as(db, user, (tx) => tx.query<T>(sql, params))).rows

beforeEach(async () => {
  db = await createDb()
  admin = await createUser(db, { nome: 'Admin', role: 'admin' })
  sala = await createSala(db, 'Sub', { categoria: 'sublocatario' })
  prof = await createProfissional(db, { nome: 'Prof', salas: [sala] })
  outro = await createProfissional(db, { nome: 'Outro', salas: [sala] })
})

const criarSerie = (user: string, cliente: string | null, paciente: string | null) =>
  q<{ r: { serie_id: string } }>(
    user,
    `select criar_serie(p_sala => $1, p_cliente => $2, p_titulo => 'Sessão', p_observacoes => null,
                        p_frequencia => 'semanal', p_data_inicio => '2030-03-05', p_data_fim => '2030-03-19',
                        p_hora_inicio => '10:00', p_hora_fim => '11:00', p_paciente => $3) as r`,
    [sala, cliente, paciente],
  )

describe('paciente', () => {
  test('profissional grava o nome do paciente na reserva', async () => {
    const [r] = await q<{ paciente: string }>(
      prof.id,
      `insert into reservas (sala_id, criado_por, cliente_id, titulo, paciente, inicio, fim)
       values ($1, $2, $3, 'Sessão', 'Maria Souza', '2030-03-05 10:00-03', '2030-03-05 11:00-03') returning paciente`,
      [sala, prof.id, prof.clienteId],
    )
    expect(r.paciente).toBe('Maria Souza')
  })

  test('nome acima de 120 caracteres é recusado', async () => {
    await expect(
      q(prof.id, `insert into reservas (sala_id, criado_por, cliente_id, titulo, paciente, inicio, fim)
                  values ($1, $2, $3, 'Sessão', $4, '2030-03-05 10:00-03', '2030-03-05 11:00-03')`, [
        sala, prof.id, prof.clienteId, 'x'.repeat(121),
      ]),
    ).rejects.toMatchObject({ code: '23514' })
  })

  test('criar_serie grava o paciente na série e em todas as sessões', async () => {
    const [{ r }] = await criarSerie(prof.id, prof.clienteId, 'João Lima')
    const sessoes = await q<{ paciente: string }>(admin, `select paciente from reservas where serie_id = $1`, [r.serie_id])
    expect(sessoes.map((s) => s.paciente)).toEqual(['João Lima', 'João Lima', 'João Lima'])
    const [serie] = await q<{ paciente: string }>(admin, `select paciente from series where id = $1`, [r.serie_id])
    expect(serie.paciente).toBe('João Lima')
  })

  test('alterar_serie_a_partir troca o paciente das próximas; sem informar, mantém', async () => {
    const [{ r }] = await criarSerie(prof.id, prof.clienteId, 'João Lima')
    const ids = (await q<{ id: string }>(admin, `select id from reservas where serie_id = $1 order by inicio`, [r.serie_id])).map((x) => x.id)
    await q(prof.id, `select alterar_serie_a_partir(p_reserva => $1, p_desloc_inicio => '60 minutes', p_desloc_fim => '60 minutes')`, [ids[0]])
    expect((await q<{ paciente: string }>(admin, `select paciente from reservas where id = $1`, [ids[2]]))[0].paciente).toBe('João Lima')
    await q(prof.id, `select alterar_serie_a_partir(p_reserva => $1, p_paciente => 'Ana Reis')`, [ids[1]])
    const nomes = (await q<{ paciente: string }>(admin, `select paciente from reservas where serie_id = $1 order by inicio`, [r.serie_id])).map((x) => x.paciente)
    expect(nomes).toEqual(['João Lima', 'Ana Reis', 'Ana Reis'])
    await q(prof.id, `select alterar_serie_a_partir(p_reserva => $1, p_limpar_paciente => true)`, [ids[2]])
    expect((await q<{ paciente: string | null }>(admin, `select paciente from reservas where id = $1`, [ids[2]]))[0].paciente).toBeNull()
  })

  test('blocos "Ocupado" de outro profissional não trazem o paciente', async () => {
    await q(prof.id, `insert into reservas (sala_id, criado_por, cliente_id, titulo, paciente, inicio, fim)
                      values ($1, $2, $3, 'Sessão', 'Maria Souza', '2030-03-05 10:00-03', '2030-03-05 11:00-03')`, [
      sala, prof.id, prof.clienteId,
    ])
    const blocos = await q<Record<string, unknown>>(outro.id, `select * from agenda_ocupado('2030-03-05 00:00-03', '2030-03-06 00:00-03')`)
    expect(blocos).toHaveLength(1)
    expect(Object.keys(blocos[0]).sort()).toEqual(['fim', 'inicio', 'sala_id'])
    expect(await q(outro.id, `select id from reservas where paciente is not null`)).toHaveLength(0)
  })
})
