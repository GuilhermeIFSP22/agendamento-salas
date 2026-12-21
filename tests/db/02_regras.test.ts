import { beforeEach, describe, expect, test } from 'vitest'
import type { PGlite } from '@electric-sql/pglite'
import { as, createDb, createProfissional, createSala, createUser, insertReserva } from './harness'

// 2030-03-05 = terça; 2030-03-09 = sábado. Horário padrão: seg–sex 08:00–18:00.
const D = '2030-03-05'
let db: PGlite
let admin: string
let basico: string
let clienteBasico: string
let sala: string

beforeEach(async () => {
  db = await createDb()
  admin = await createUser(db, { nome: 'Admin', role: 'admin' })
  sala = await createSala(db, 'Sala 1')
  const p = await createProfissional(db, { nome: 'Profissional', salas: [sala] })
  basico = p.id
  clienteBasico = p.clienteId
})

const reservaAs = (user: string | null, inicio: string, fim: string, extra: { sala_id?: string } = {}) =>
  as(db, user, (tx) =>
    insertReserva(tx, {
      sala_id: extra.sala_id ?? sala,
      criado_por: user ?? admin,
      cliente_id: user === basico ? clienteBasico : null,
      inicio,
      fim,
    }),
  )

/** Insere sem passar pelos triggers (simula dado legado / estado já existente). */
async function insertRaw(inicio: string, fim: string, criado_por: string): Promise<string> {
  await db.exec(`set session_replication_role = replica`)
  try {
    return await insertReserva(db, { sala_id: sala, criado_por, cliente_id: criado_por === basico ? clienteBasico : null, inicio, fim })
  } finally {
    await db.exec(`set session_replication_role = origin`)
  }
}

describe('horário de funcionamento', () => {
  test('aceita 08:00 de São Paulo enviado em UTC (11:00Z)', async () => {
    await expect(reservaAs(basico, '2030-03-05T11:00:00Z', '2030-03-05T12:00:00Z')).resolves.toBeTypeOf('string')
  })

  test('recusa 07:30 local', async () => {
    await expect(reservaAs(basico, `${D} 07:30-03`, `${D} 08:30-03`)).rejects.toMatchObject({ message: 'FORA_DO_HORARIO' })
  })

  test('recusa reserva que passa do fechamento', async () => {
    await expect(reservaAs(basico, `${D} 17:00-03`, `${D} 19:00-03`)).rejects.toMatchObject({ message: 'FORA_DO_HORARIO' })
  })

  test('recusa reserva que atravessa a meia-noite', async () => {
    await expect(reservaAs(basico, `${D} 23:00-03`, '2030-03-06 01:00-03')).rejects.toMatchObject({
      message: 'FORA_DO_HORARIO',
    })
  })

  test('recusa horário desalinhado da granularidade de 30 min', async () => {
    await expect(reservaAs(basico, `${D} 08:15-03`, `${D} 09:00-03`)).rejects.toMatchObject({ message: 'FORA_DO_HORARIO' })
  })

  test('recusa sábado (dia fechado no horário)', async () => {
    await expect(reservaAs(basico, '2030-03-09 10:00-03', '2030-03-09 11:00-03')).rejects.toMatchObject({
      message: 'FORA_DO_HORARIO',
    })
  })

  test('nova versão do horário vale só a partir da sua vigência', async () => {
    await db.query(`insert into horarios_funcionamento (vigente_desde, horarios) values ('2030-04-01', $1)`, [
      JSON.stringify({ '0': null, '1': ['09:00', '17:00'], '2': ['09:00', '17:00'], '3': ['09:00', '17:00'], '4': ['09:00', '17:00'], '5': ['09:00', '17:00'], '6': null }),
    ])
    await expect(reservaAs(basico, `${D} 08:00-03`, `${D} 09:00-03`)).resolves.toBeTypeOf('string')
    await expect(reservaAs(basico, '2030-04-02 08:00-03', '2030-04-02 09:00-03')).rejects.toMatchObject({
      message: 'FORA_DO_HORARIO',
    })
  })
})

describe('fechamentos e salas', () => {
  test('recusa dia de fechamento', async () => {
    await db.query(`insert into fechamentos (data, motivo) values ($1, 'Feriado')`, [D])
    await expect(reservaAs(basico, `${D} 10:00-03`, `${D} 11:00-03`)).rejects.toMatchObject({ message: 'DIA_FECHADO' })
  })

  test('recusa sala inativa', async () => {
    await db.query(`update salas set ativa = false where id = $1`, [sala])
    await expect(reservaAs(basico, `${D} 10:00-03`, `${D} 11:00-03`)).rejects.toMatchObject({ message: 'SALA_INATIVA' })
  })
})

describe('edição de reservas existentes', () => {
  test('editar só o título funciona mesmo se a reserva hoje violaria o horário', async () => {
    const id = await reservaAs(basico, `${D} 08:00-03`, `${D} 09:00-03`)
    await db.query(`insert into horarios_funcionamento (vigente_desde, horarios) values ('2030-03-01', $1)`, [
      JSON.stringify({ '2': ['09:00', '17:00'] }),
    ])
    await expect(
      as(db, basico, (tx) => tx.query(`update reservas set titulo = 'Novo' where id = $1`, [id])),
    ).resolves.toBeTruthy()
    await expect(
      as(db, basico, (tx) => tx.query(`update reservas set inicio = $2 where id = $1`, [id, `${D} 08:30-03`])),
    ).rejects.toMatchObject({ message: 'FORA_DO_HORARIO' })
  })
})

describe('reservas no passado', () => {
  test('profissional não cria reserva no passado', async () => {
    await expect(reservaAs(basico, '2020-03-03 10:00-03', '2020-03-03 11:00-03')).rejects.toMatchObject({
      message: 'PASSADO_SOMENTE_ADMIN',
    })
  })

  test('admin cria reserva no passado', async () => {
    await expect(reservaAs(admin, '2020-03-03 10:00-03', '2020-03-03 11:00-03')).resolves.toBeTypeOf('string')
  })

  test('profissional não cancela direto a própria reserva em andamento (menos de 24h exige aceite)', async () => {
    const id = await insertRaw(
      new Date(Date.now() - 3600_000).toISOString(),
      new Date(Date.now() + 3600_000).toISOString(),
      basico,
    )
    await expect(
      as(db, basico, (tx) => tx.query(`update reservas set status = 'cancelada' where id = $1`, [id])),
    ).rejects.toMatchObject({ message: 'CANCELAMENTO_REQUER_ACEITE' })
  })

  test('profissional não move a própria reserva futura para o passado', async () => {
    const id = await reservaAs(basico, `${D} 10:00-03`, `${D} 11:00-03`)
    await expect(
      as(db, basico, (tx) =>
        tx.query(`update reservas set inicio = $2, fim = $3 where id = $1`, [id, '2025-03-04 10:00-03', '2025-03-04 11:00-03']),
      ),
    ).rejects.toMatchObject({ message: 'PASSADO_SOMENTE_ADMIN' })
  })

  test('admin move reserva para o passado', async () => {
    const id = await reservaAs(admin, `${D} 10:00-03`, `${D} 11:00-03`)
    await expect(
      as(db, admin, (tx) =>
        tx.query(`update reservas set inicio = $2, fim = $3 where id = $1`, [id, '2025-03-04 10:00-03', '2025-03-04 11:00-03']),
      ),
    ).resolves.toBeTruthy()
  })

  test('profissional não cancela reserva já encerrada', async () => {
    const id = await insertRaw('2020-03-03 10:00-03', '2020-03-03 11:00-03', basico)
    await expect(
      as(db, basico, (tx) => tx.query(`update reservas set status = 'cancelada' where id = $1`, [id])),
    ).rejects.toMatchObject({ message: 'PASSADO_SOMENTE_ADMIN' })
  })
})

describe('auditoria', () => {
  test('registra criação, alteração e cancelamento com autor', async () => {
    const id = await reservaAs(admin, `${D} 10:00-03`, `${D} 11:00-03`)
    await as(db, admin, (tx) => tx.query(`update reservas set titulo = 'Outro' where id = $1`, [id]))
    await as(db, admin, (tx) => tx.query(`update reservas set status = 'cancelada' where id = $1`, [id]))

    const hist = await db.query<{ acao: string; alterado_por: string }>(
      `select acao, alterado_por from reservas_historico where reserva_id = $1 order by alterado_em, id`,
      [id],
    )
    expect(hist.rows.map((r) => r.acao)).toEqual(['criada', 'alterada', 'cancelada'])
    expect(hist.rows.every((r) => r.alterado_por === admin)).toBe(true)

    const r = await db.query<{ cancelado_em: Date | null; cancelado_por: string }>(
      `select cancelado_em, cancelado_por from reservas where id = $1`,
      [id],
    )
    expect(r.rows[0].cancelado_em).not.toBeNull()
    expect(r.rows[0].cancelado_por).toBe(admin)
  })
})
