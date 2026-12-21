import { requireProfile } from '@/lib/auth/session'
import { createServerClient } from '@/lib/supabase/server'
import { UsuariosAdmin } from '@/components/admin/UsuariosAdmin'
import type { Profile } from '@/lib/types/domain'

export const metadata = { title: 'Usuários · Administração' }

export default async function UsuariosPage() {
  const eu = await requireProfile({ admin: true })
  const supabase = await createServerClient()
  const { data } = await supabase.from('profiles').select('id, nome, email, role, ativo').in('role', ['admin', 'secretaria']).order('nome')
  return <UsuariosAdmin usuarios={(data ?? []) as Profile[]} euId={eu.id} />
}
