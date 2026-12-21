import 'server-only'
import { cache } from 'react'
import { redirect } from 'next/navigation'
import { createServerClient } from '@/lib/supabase/server'
import type { Profile } from '@/lib/types/domain'

/** Perfil do usuário logado (ou null). Memoizado por requisição. */
export const getSessionProfile = cache(async (): Promise<Profile | null> => {
  const supabase = await createServerClient()
  const { data } = await supabase.auth.getClaims()
  const userId = data?.claims?.sub
  if (!userId) return null
  const { data: profile } = await supabase
    .from('profiles')
    .select('id, nome, email, role, ativo')
    .eq('id', userId)
    .maybeSingle()
  if (!profile || !profile.ativo) return null
  const { data: cliente } = await supabase.from('clientes').select('id').eq('profile_id', userId).maybeSingle()
  return { ...profile, cliente_id: (cliente?.id as string | undefined) ?? null } as Profile
})

/** Exige usuário logado (e opcionalmente admin); redireciona caso contrário. */
export async function requireProfile(opts: { admin?: boolean } = {}): Promise<Profile> {
  const profile = await getSessionProfile()
  if (!profile) redirect('/login')
  if (opts.admin && profile.role !== 'admin') redirect('/agenda')
  return profile
}
