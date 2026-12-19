import { beforeEach, describe, expect, test } from 'vitest'
import type { PGlite } from '@electric-sql/pglite'
import { as, createDb, createSala, createUser, insertReserva } from './harness'

const D = '2030-03-05'
const H917 = { '0': null, '1': ['09:00', '17:00'], '2': ['09:00', '17:00'], '3': ['09:00', '17:00'], '4': ['09:00', '17:00'], '5': ['09:00', '17:00'], '6': null }
let db: PGlite
let admin: string
let basico: string
let sala: string

beforeEach(async () => {
  db = await createDb()
  admin = await createUser(db, { nome: 'Admin', role: 'admin' })
  basico = await createUser(db, { nome: 'Basico' })
  sala = await createSala(db, 'Sala 1')
})

const reserva = (inicio: string, fim: string) =>
  as(db, admin, (tx) => insertReserva(tx, { sala_id: sala, criado_por: admin, inicio, fim }))
const rpc = (user: string, sql: string, params: unknown[] = []) => as(db, user, (tx) => tx.query(sql, params))
const hojeSP = async () =>
  (await db.query<{ d: string }>(`select ((now() at time zone 'America/Sao_Paulo')::date)::text as d`)).rows[0].d

describe('desativar/reativar sala', () => {
  test('bloqueia quando há reserva futura e lista os ids', async () => {
    const id = await reserva(`${D} 10:00-03`, `${D} 11:00-03`)
    const err = await rpc(admin, 'select desativar_sala($1)', [sala]).catch((e) => e)
    expect(err).toMatchObject({ message: 'RESERVAS_FUTURAS_AFETADAS' })
    expect(JSON.parse(err.detail)).toEqual([id])
  })

  test('desativa após cancelar as reservas futuras', async () => {
    const id = await reserva(`${D} 10:00-03`, `${D} 11:00-03`)
    await rpc(admin, `update reservas set status = 'cancelada' where id = $1`, [id])
    await rpc(admin, 'select desativar_sala($1)', [sala])
    const { rows } = await db.query<{ ativa: boolean; desativada_em: string }>(
      `select ativa, desativada_em::text from salas where id = $1`,
      [sala],
    )
    expect(rows[0]).toEqual({ ativa: false, desativada_em: await hojeSP() })
  })

  test('reativar preserva ativa_desde, limpa desativada_em e fecha o período de inatividade', async () => {
    await db.query(`update salas set ativa_desde = '2025-01-01' where id = $1`, [sala])
    await rpc(admin, 'select desativar_sala($1)', [sala])
    await rpc(admin, 'select reativar_sala($1)', [sala])
    const { rows } = await db.query(`select ativa, ativa_desde::text, desativada_em from salas where id = $1`, [sala])
    expect(rows[0]).toEqual({ ativa: true, ativa_desde: '2025-01-01', desativada_em: null })
    const hoje = await hojeSP()
    const inat = await db.query(`select de::text, ate::text from salas_inatividade where sala_id = $1`, [sala])
    expect(inat.rows).toEqual([{ de: hoje, ate: hoje }])
  })

  test('desativar abre um período de inatividade', async () => {
    await rpc(admin, 'select desativar_sala($1)', [sala])
    const inat = await db.query(`select de::text, ate from salas_inatividade where sala_id = $1`, [sala])
    expect(inat.rows).toEqual([{ de: await hojeSP(), ate: null }])
  })
})

describe('salvar horário', () => {
  test('bloqueia encurtamento que deixa reserva futura fora do horário', async () => {
    await reserva(`${D} 08:00-03`, `${D} 09:00-03`)
    await expect(
      rpc(admin, 'select salvar_horario($1, $2)', ['2030-03-01', JSON.stringify(H917)]),
    ).rejects.toMatchObject({ message: 'RESERVAS_FUTURAS_AFETADAS' })
  })

  test('cria nova versão quando não há conflitos', async () => {
    await reserva(`${D} 10:00-03`, `${D} 11:00-03`)
    await rpc(admin, 'select salvar_horario($1, $2)', ['2030-03-01', JSON.stringify(H917)])
    const { rows } = await db.query(`select horarios from horarios_funcionamento where vigente_desde = '2030-03-01'`)
    expect(rows[0]).toEqual({ horarios: H917 })
  })

  test('recusa vigência no passado', async () => {
    await expect(
      rpc(admin, 'select salvar_horario($1, $2)', ['2020-01-02', JSON.stringify(H917)]),
    ).rejects.toMatchObject({ message: 'VIGENCIA_NO_PASSADO' })
  })

  test('recusa horário malformado (abre depois de fechar)', async () => {
    await expect(
      rpc(admin, 'select salvar_horario($1, $2)', ['2030-03-01', JSON.stringify({ ...H917, '1': ['18:00', '08:00'] })]),
    ).rejects.toMatchObject({ message: 'HORARIO_INVALIDO' })
  })

  test('reservas_afetadas_horario retorna só a reserva conflitante e respeita versões futuras', async () => {
    const conflitante = await reserva(`${D} 08:00-03`, `${D} 09:00-03`)
    await reserva(`${D} 10:00-03`, `${D} 11:00-03`)
    // Versão já agendada a partir de abril (08–18) governa abril em diante.
    await db.query(`insert into horarios_funcionamento (vigente_desde, horarios) values ('2030-04-01', $1)`, [
      JSON.stringify({ ...H917, '2': ['08:00', '18:00'] }),
    ])
    await reserva('2030-04-02 08:00-03', '2030-04-02 09:00-03')
    const { rows } = await rpc(admin, 'select id from reservas_afetadas_horario($1, $2)', ['2030-03-01', JSON.stringify(H917)])
    expect(rows).toEqual([{ id: conflitante }])
  })
})

describe('fechamentos', () => {
  test('bloqueia fechamento em dia com reserva', async () => {
    await reserva(`${D} 10:00-03`, `${D} 11:00-03`)
    await expect(rpc(admin, `select criar_fechamento($1, 'Feriado')`, [D])).rejects.toMatchObject({
      message: 'RESERVAS_FUTURAS_AFETADAS',
    })
  })

  test('cria fechamento em dia livre', async () => {
    await rpc(admin, `select criar_fechamento($1, 'Feriado')`, ['2030-03-06'])
    const { rows } = await db.query(`select motivo from fechamentos where data = '2030-03-06'`)
    expect(rows).toEqual([{ motivo: 'Feriado' }])
  })
})

describe('somente admin', () => {
  test.each([
    ['select desativar_sala($1)', () => [sala]],
    ['select reativar_sala($1)', () => [sala]],
    ['select salvar_horario($1, $2)', () => ['2030-03-01', JSON.stringify(H917)]],
    [`select criar_fechamento($1, 'x')`, () => ['2030-03-06']],
    ['select * from reservas_afetadas_sala($1)', () => [sala]],
  ])('%s recusa usuário básico', async (sql, params) => {
    await expect(rpc(basico, sql, params())).rejects.toMatchObject({ message: 'SOMENTE_ADMIN' })
  })
})
