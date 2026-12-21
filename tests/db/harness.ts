import { PGlite, type Transaction } from '@electric-sql/pglite'
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'

const root = path.resolve(__dirname, '../..')

const extensions = { btree_gist, pgcrypto }
let template: Promise<File | Blob> | null = null

async function buildTemplate(): Promise<File | Blob> {
  const db = await PGlite.create({ extensions })
  await db.exec(readFileSync(path.join(__dirname, 'supabase-stub.sql'), 'utf8'))
  const dir = path.join(root, 'supabase/migrations')
  for (const f of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
    await db.exec(readFileSync(path.join(dir, f), 'utf8'))
  }
  const dump = await db.dumpDataDir('none')
  await db.close()
  return dump
}

/** Cria um Postgres em memória com o stub do Supabase e todas as migrations aplicadas (template em cache por arquivo de teste). */
export async function createDb(): Promise<PGlite> {
  template ??= buildTemplate()
  return PGlite.create({ extensions, loadDataDir: await template })
}

type Q = Pick<PGlite, 'query'>

/** Executa `fn` numa transação como o usuário autenticado `userId` (RLS ativo). null = superusuário. */
export async function as<T>(db: PGlite, userId: string | null, fn: (tx: Transaction) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    if (userId) {
      await tx.query(`select set_config('request.jwt.claims', $1, true)`, [
        JSON.stringify({ sub: userId, role: 'authenticated' }),
      ])
      await tx.exec('set local role authenticated')
    }
    return fn(tx)
  })
}

let userSeq = 0

/** Cria usuário em auth.users (o trigger cria o profile) e ajusta o perfil. */
export async function createUser(
  db: PGlite,
  opts: { nome: string; role?: 'admin' | 'secretaria' | 'profissional'; ativo?: boolean },
): Promise<string> {
  userSeq += 1
  const email = `user${userSeq}@teste.local`
  const { rows } = await db.query<{ id: string }>(
    `insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id`,
    [email, JSON.stringify({ nome: opts.nome })],
  )
  const id = rows[0].id
  await db.query(`update public.profiles set role = $2, ativo = $3 where id = $1`, [
    id,
    opts.role ?? 'profissional',
    opts.ativo ?? true,
  ])
  return id
}

/** Profissional com login, cliente ligado e salas liberadas. */
export async function createProfissional(
  db: PGlite,
  opts: { nome: string; salas: string[] },
): Promise<{ id: string; clienteId: string }> {
  const id = await createUser(db, { nome: opts.nome, role: 'profissional' })
  const { rows } = await db.query<{ id: string }>(
    `insert into public.clientes (nome, profile_id) values ($1, $2) returning id`,
    [opts.nome, id],
  )
  const clienteId = rows[0].id
  for (const sala of opts.salas) {
    await db.query(`insert into public.clientes_salas (cliente_id, sala_id) values ($1, $2)`, [clienteId, sala])
  }
  return { id, clienteId }
}

export async function createSala(db: Q, nome = 'Sala', extra: Record<string, unknown> = {}): Promise<string> {
  const cols = ['nome', ...Object.keys(extra)]
  const vals = [nome, ...Object.values(extra)]
  const { rows } = await db.query<{ id: string }>(
    `insert into public.salas (${cols.join(',')}) values (${cols.map((_, i) => `$${i + 1}`).join(',')}) returning id`,
    vals,
  )
  return rows[0].id
}

export type ReservaSeed = {
  sala_id: string
  criado_por: string
  inicio: string
  fim: string
  status?: string
  titulo?: string
  cliente_id?: string | null
}

export async function insertReserva(q: Q, r: ReservaSeed): Promise<string> {
  const { rows } = await q.query<{ id: string }>(
    `insert into public.reservas (sala_id, criado_por, inicio, fim, status, titulo, cliente_id)
     values ($1, $2, $3, $4, $5, $6, $7) returning id`,
    [r.sala_id, r.criado_por, r.inicio, r.fim, r.status ?? 'confirmada', r.titulo ?? 'Reunião', r.cliente_id ?? null],
  )
  return rows[0].id
}
