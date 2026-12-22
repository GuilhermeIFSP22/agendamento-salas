import { beforeEach, describe, expect, test } from 'vitest'
import type { PGlite } from '@electric-sql/pglite'
import { as, createDb, createSala, createUser } from './harness'

// Ajustes da revisão final em alterar_serie_a_partir:
// NULL = manter o valor de cada sessão; limpar observações/cliente só com flag explícita;
// sessão que ficaria com horário inválido vira falha 'horario_invalido' (não aborta tudo).

let db: PGlite
let admin: string
let sala: string
let sala2: string

const q = async <T>(sql: string, params: unknown[] = []) => (await as(db, admin, (tx) => tx.query<T>(sql, params))).rows

type ResAlterar = { alteradas: number; falhas: { data: string; motivo: string }[] }

async function serie(n = 3): Promise<{ serie: string; sessoes: string[] }> {
  const s = (
    await q<{ id: string }>(
      `insert into series (sala_id, titulo, frequencia, data_inicio, data_fim, hora_inicio, hora_fim, criado_por)
       values ($1, 'Sessão', 'semanal', '2030-03-05', '2030-03-19', '10:00', '11:00', $2) returning id`,
      [sala, admin],
    )
  )[0].id
  const sessoes: string[] = []
  for (let k = 0; k < n; k++) {
    const r = await q<{ id: string }>(
      `insert into reservas (sala_id, criado_por, titulo, observacoes, inicio, fim, serie_id, serie_ordem)
       values ($1, $2, 'Sessão', 'obs geral', timestamptz '2030-03-05 10:00-03' + make_interval(days => $3 * 7),
               timestamptz '2030-03-05 11:00-03' + make_interval(days => $3 * 7), $4, $3 + 1) returning id`,
      [sala, admin, k, s],
    )
    sessoes.push(r[0].id)
  }
  return { serie: s, sessoes }
}

const alterar = async (args: Record<string, unknown>) => {
  const nomes = Object.keys(args)
  const sql = `select alterar_serie_a_partir(${nomes.map((n, i) => `${n} => $${i + 1}`).join(', ')}) as r`
  return (await q<{ r: ResAlterar }>(sql, Object.values(args)))[0].r
}
const sessao = async (id: string) =>
  (
    await q<{ sala_id: string; observacoes: string | null; cliente_id: string | null; ini: string; fim: string }>(
      `select sala_id, observacoes, cliente_id,
              to_char(inicio at time zone 'America/Sao_Paulo', 'HH24:MI') as ini,
              to_char(fim at time zone 'America/Sao_Paulo', 'HH24:MI') as fim
       from reservas where id = $1`,
      [id],
    )
  )[0]

beforeEach(async () => {
  db = await createDb()
  admin = await createUser(db, { nome: 'Admin', role: 'admin' })
  sala = await createSala(db, 'Sala A')
  sala2 = await createSala(db, 'Sala B')
})

describe('alterar_serie_a_partir: campos nulos mantêm o valor de cada sessão', () => {
  test('mudar só o horário preserva sala, observações e cliente das sessões seguintes', async () => {
    const { sessoes } = await serie()
    const cliente = (await q<{ id: string }>(`insert into clientes (nome) values ('C') returning id`))[0].id
    await q(`update reservas set sala_id = $2, observacoes = 'trazer laudo', cliente_id = $3 where id = $1`, [sessoes[2], sala2, cliente])

    const r = await alterar({ p_reserva: sessoes[0], p_desloc_inicio: '60 minutes', p_desloc_fim: '60 minutes' })

    expect(r).toEqual({ alteradas: 3, falhas: [] })
    expect(await sessao(sessoes[2])).toEqual({ sala_id: sala2, observacoes: 'trazer laudo', cliente_id: cliente, ini: '11:00', fim: '12:00' })
    expect((await sessao(sessoes[1])).observacoes).toBe('obs geral')
  })

  test('limpar observações e cliente só com as flags explícitas', async () => {
    const { sessoes } = await serie()
    const r = await alterar({ p_reserva: sessoes[0], p_limpar_observacoes: true, p_limpar_cliente: true })
    expect(r.alteradas).toBe(3)
    expect((await sessao(sessoes[1])).observacoes).toBeNull()
  })

  test('valores informados continuam sendo aplicados', async () => {
    const { sessoes } = await serie()
    await alterar({ p_reserva: sessoes[0], p_sala: sala2, p_observacoes: 'nova obs' })
    expect(await sessao(sessoes[2])).toMatchObject({ sala_id: sala2, observacoes: 'nova obs' })
  })
})

describe('alterar_serie_a_partir: horário inválido por sessão', () => {
  test('sessão que ficaria com fim antes do início vira falha e as demais seguem', async () => {
    const { serie: s, sessoes } = await serie()
    // A primeira sessão foi alongada antes ("só esta"): 10:00–12:00; as outras seguem 10:00–11:00.
    await q(`update reservas set fim = fim + interval '1 hour' where id = $1`, [sessoes[0]])

    // Base 10:00–12:00 → 12:00–12:30 (início +120, fim +30); nas outras daria 12:00–11:30.
    const r = await alterar({ p_reserva: sessoes[0], p_desloc_inicio: '120 minutes', p_desloc_fim: '30 minutes' })

    expect(r.alteradas).toBe(1)
    expect(r.falhas.map((f) => f.motivo)).toEqual(['horario_invalido', 'horario_invalido'])
    expect(await sessao(sessoes[1])).toMatchObject({ ini: '10:00', fim: '11:00' })
    // A regra da série não pode ficar inválida.
    const [row] = await q<{ ok: boolean }>(`select hora_fim > hora_inicio as ok from series where id = $1`, [s])
    expect(row.ok).toBe(true)
  })
})
