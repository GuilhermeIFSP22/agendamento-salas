import { beforeAll, describe, expect, test } from 'vitest'
import type { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { as, createDb } from './harness'

let db: PGlite
let adminId: string

beforeAll(async () => {
  db = await createDb()
  await db.exec(readFileSync(path.resolve(__dirname, '../../supabase/seed.sql'), 'utf8'))
  adminId = (await db.query<{ id: string }>(`select id from profiles where role = 'admin'`)).rows[0].id
})

describe('seed fictício', () => {
  test('cria admin, profissional e secretária de teste com login por e-mail', async () => {
    const { rows } = await db.query(`select email, role from profiles order by role, email`)
    expect(rows).toEqual([
      { email: 'admin@teste.local', role: 'admin' },
      { email: 'profissional@teste.local', role: 'profissional' },
      { email: 'secretaria@teste.local', role: 'secretaria' },
    ])
    const ids = await db.query(`select provider from auth.identities`)
    expect(ids.rows).toHaveLength(3)
  })

  test('profissional de teste tem cliente ligado e 2 salas sublocatario liberadas', async () => {
    const { rows } = await db.query<{ nome: string; categoria: string }>(`
      select s.nome, s.categoria from clientes c
      join profiles p on p.id = c.profile_id
      join clientes_salas cs on cs.cliente_id = c.id
      join salas s on s.id = cs.sala_id
      where p.email = 'profissional@teste.local'
      order by s.nome`)
    expect(rows).toEqual([
      { nome: 'Sala 5', categoria: 'sublocatario' },
      { nome: 'Sala 6', categoria: 'sublocatario' },
    ])
  })

  test('profissional de teste tem reservas próprias só nas salas dele e não aparece como criador das dos outros', async () => {
    const { rows } = await db.query<{ proprias: number; fora: number; criadas: number }>(`
      with p as (select c.id as cliente, c.profile_id from clientes c
                 join profiles pr on pr.id = c.profile_id where pr.email = 'profissional@teste.local')
      select
        (select count(*)::int from reservas r, p where r.cliente_id = p.cliente) as proprias,
        (select count(*)::int from reservas r join salas s on s.id = r.sala_id, p
          where r.cliente_id = p.cliente and s.categoria <> 'sublocatario') as fora,
        (select count(*)::int from reservas r, p
          where r.criado_por = p.profile_id and r.cliente_id is distinct from p.cliente) as criadas`)
    expect(rows[0].proprias).toBeGreaterThan(0)
    expect(rows[0].fora).toBe(0)
    expect(rows[0].criadas).toBe(0)
  })

  test('há 2 pedidos de acesso pendentes', async () => {
    const { rows } = await db.query<{ n: number }>(`select count(*)::int as n from solicitacoes_acesso`)
    expect(rows[0].n).toBe(2)
  })

  test('cria 6 salas ativas e ao menos 10 clientes', async () => {
    const s = await db.query<{ n: number }>(`select count(*)::int as n from salas where ativa`)
    const c = await db.query<{ n: number }>(`select count(*)::int as n from clientes`)
    expect(s.rows[0].n).toBe(6)
    expect(c.rows[0].n).toBeGreaterThanOrEqual(10)
  })

  test('gera mais de 500 reservas no passado e no futuro, com ~8% canceladas', async () => {
    const { rows } = await db.query<{ total: number; passadas: number; futuras: number; canc: number }>(`
      select count(*)::int as total,
             count(*) filter (where fim < now())::int as passadas,
             count(*) filter (where inicio > now())::int as futuras,
             count(*) filter (where status = 'cancelada')::int as canc
      from reservas`)
    const r = rows[0]
    expect(r.total).toBeGreaterThan(500)
    expect(r.passadas).toBeGreaterThan(0)
    expect(r.futuras).toBeGreaterThan(0)
    expect(r.canc / r.total).toBeGreaterThan(0.04)
    expect(r.canc / r.total).toBeLessThan(0.12)
  })

  test('Sala 1 e Sala 3 lideram a ocupação', async () => {
    const { rows } = await as(db, adminId, (tx) =>
      tx.query<{ nome: string }>(
        `select nome from ocupacao_por_sala(current_date - 90, current_date + 30, null) limit 2`,
      ),
    )
    expect(rows.map((r) => r.nome).sort()).toEqual(['Sala 1', 'Sala 3'])
  })

  test('pico em terça ou quarta à tarde', async () => {
    const { rows } = await as(db, adminId, (tx) =>
      tx.query<{ pico_dow: number; pico_hora: number }>(
        `select pico_dow, pico_hora from dashboard_kpis(current_date - 90, current_date + 30, null)`,
      ),
    )
    expect([2, 3]).toContain(rows[0].pico_dow)
    expect(rows[0].pico_hora).toBeGreaterThanOrEqual(14)
    expect(rows[0].pico_hora).toBeLessThan(16)
  })

  test('financeiro de teste tem valores', async () => {
    const { rows } = await as(db, adminId, (tx) =>
      tx.query<{ faturamento_mensal: string; faturamento_hora: string; reservas_sem_valor: number; salas_sem_valor: number }>(
        `select * from financeiro_kpis(current_date - 90, current_date + 30, null)`,
      ),
    )
    expect(Number(rows[0].faturamento_mensal)).toBeGreaterThan(0)
    expect(Number(rows[0].faturamento_hora)).toBeGreaterThan(0)
    expect(rows[0].reservas_sem_valor).toBe(0)
    expect(rows[0].salas_sem_valor).toBe(0)
  })

  test('reservas antigas por hora guardam o valor antigo', async () => {
    const { rows } = await db.query<{ antigas: number; recentes: number }>(`
      select count(*) filter (where r.inicio < now() - interval '45 days' and rv.valor_hora < vh.valor)::int as antigas,
             count(*) filter (where r.inicio >= now() - interval '45 days' and rv.valor_hora is distinct from vh.valor)::int as recentes
      from reservas r
      join reservas_valores rv on rv.reserva_id = r.id
      join salas_valor_hora vh on vh.sala_id = r.sala_id`)
    expect(rows[0].antigas).toBeGreaterThan(0)
    expect(rows[0].recentes).toBe(0)
  })

  test('profissional de teste tem pedidos de cancelamento pendente, aceito e recusado', async () => {
    const { rows } = await db.query<{ status: string; reserva_status: string }>(`
      select p.status, r.status as reserva_status
      from cancelamentos_solicitados p join reservas r on r.id = p.reserva_id
      join clientes c on c.id = p.cliente_id join profiles pr on pr.id = c.profile_id
      where pr.email = 'profissional@teste.local'
      order by p.status`)
    expect(rows).toEqual([
      { status: 'aceito', reserva_status: 'cancelada' },
      { status: 'pendente', reserva_status: 'confirmada' },
      { status: 'recusado', reserva_status: 'confirmada' },
    ])
  })

  test('profissional de teste tem uma série quinzenal própria numa sala liberada', async () => {
    const { rows } = await db.query<{ sessoes: number; categoria: string; criador: string; liberada: boolean }>(`
      select (select count(*)::int from reservas r where r.serie_id = se.id) as sessoes,
             s.categoria, pr.email as criador,
             exists (select 1 from clientes_salas cs where cs.cliente_id = se.cliente_id and cs.sala_id = se.sala_id) as liberada
      from series se
      join clientes c on c.id = se.cliente_id
      join profiles p on p.id = c.profile_id
      join profiles pr on pr.id = se.criado_por
      join salas s on s.id = se.sala_id
      where se.frequencia = 'quinzenal' and p.email = 'profissional@teste.local'`)
    expect(rows).toHaveLength(1)
    expect(rows[0].sessoes).toBeGreaterThan(0)
    expect(rows[0].categoria).toBe('sublocatario')
    expect(rows[0].liberada).toBe(true)
    expect(rows[0].criador).toBe('profissional@teste.local')
  })

  test('série semanal da secretária pula só o feriado fictício', async () => {
    const { rows } = await db.query<{
      id: string; previstas: number; sessoes: number; pulou_feriado: boolean; ordens: number[]
    }>(`
      select se.id,
             (select count(*)::int from generate_series(se.data_inicio, se.data_fim, interval '7 days')) as previstas,
             (select count(*)::int from reservas r where r.serie_id = se.id) as sessoes,
             exists (select 1 from fechamentos f
                     where f.data between se.data_inicio and se.data_fim
                       and (f.data - se.data_inicio) % 7 = 0
                       and not exists (select 1 from reservas r where r.serie_id = se.id
                                       and (r.inicio at time zone 'America/Sao_Paulo')::date = f.data)) as pulou_feriado,
             (select array_agg(r.serie_ordem order by r.inicio) from reservas r where r.serie_id = se.id) as ordens
      from series se join profiles pr on pr.id = se.criado_por
      where se.frequencia = 'semanal' and pr.email = 'secretaria@teste.local'`)
    expect(rows).toHaveLength(1)
    const r = rows[0]
    expect(r.sessoes).toBe(r.previstas - 1)
    expect(r.pulou_feriado).toBe(true)
    // serie_ordem conta também a data pulada: há exatamente um buraco na sequência 1..previstas.
    const todas = Array.from({ length: r.previstas }, (_, i) => i + 1)
    expect(todas.filter((n) => !r.ordens.includes(n))).toHaveLength(1)
  })

  test('séries respeitam o limite de 6 meses e as sessões batem com o horário da série', async () => {
    const { rows } = await db.query<{ fora: number; n: number }>(`
      select count(*)::int as n,
             count(*) filter (where se.data_fim > se.data_inicio + interval '6 months'
               or (r.inicio at time zone 'America/Sao_Paulo')::time <> se.hora_inicio
               or (r.fim at time zone 'America/Sao_Paulo')::time <> se.hora_fim
               or r.sala_id <> se.sala_id
               or r.cliente_id is distinct from se.cliente_id)::int as fora
      from series se join reservas r on r.serie_id = se.id`)
    expect(rows[0].n).toBeGreaterThan(0)
    expect(rows[0].fora).toBe(0)
  })

  test('tem ao menos um dia de fechamento sem reservas', async () => {
    const { rows } = await db.query<{ n: number; r: number }>(`
      select count(*)::int as n,
             (select count(*)::int from reservas r join fechamentos f
                on (r.inicio at time zone 'America/Sao_Paulo')::date = f.data) as r
      from fechamentos`)
    expect(rows[0].n).toBeGreaterThanOrEqual(1)
    expect(rows[0].r).toBe(0)
  })
})
