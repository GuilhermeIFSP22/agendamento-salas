import 'server-only'
import { getSessionProfile } from '@/lib/auth/session'
import { createServerClient } from '@/lib/supabase/server'
import type { Profile } from '@/lib/types/domain'

export type ReservaAfetada = { id: string; titulo: string; inicio: string; fim: string; sala: string }
export type AdminResult<T = null> =
  | { ok: true; data: T }
  | { ok: false; error: string; afetadas?: ReservaAfetada[] }

type Ctx = { profile: Profile; supabase: Awaited<ReturnType<typeof createServerClient>> }

/** Garante admin ativo antes de qualquer ação administrativa (o banco também verifica). */
export async function comAdmin<T>(fn: (ctx: Ctx) => Promise<AdminResult<T>>): Promise<AdminResult<T>> {
  const profile = await getSessionProfile()
  if (!profile || profile.role !== 'admin') return { ok: false, error: 'Apenas administradores podem fazer isso.' }
  const supabase = await createServerClient()
  return fn({ profile, supabase })
}

/** Carrega os detalhes das reservas que bloquearam a mudança. */
export async function detalharAfetadas(supabase: Ctx['supabase'], ids: string[]): Promise<ReservaAfetada[]> {
  if (!ids.length) return []
  const { data } = await supabase
    .from('reservas')
    .select('id, titulo, inicio, fim, salas(nome)')
    .in('id', ids)
    .order('inicio')
  return (data ?? []).map((r) => ({
    id: r.id as string,
    titulo: r.titulo as string,
    inicio: r.inicio as string,
    fim: r.fim as string,
    sala: ((r.salas as unknown as { nome: string } | null)?.nome) ?? '',
  }))
}
