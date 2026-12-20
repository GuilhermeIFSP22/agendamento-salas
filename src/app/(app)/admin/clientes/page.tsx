import { createServerClient } from '@/lib/supabase/server'
import { ClientesAdmin } from '@/components/admin/ClientesAdmin'
import type { Cliente } from '@/lib/types/domain'

export const metadata = { title: 'Clientes · Administração' }

export default async function ClientesPage() {
  const supabase = await createServerClient()
  const { data } = await supabase.from('clientes').select('id, nome, documento, email, telefone').order('nome')
  return <ClientesAdmin clientes={(data ?? []) as Cliente[]} />
}
