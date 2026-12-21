import { createServerClient } from '@/lib/supabase/server'
import { SalasAdmin } from '@/components/admin/SalasAdmin'
import type { Sala } from '@/lib/types/domain'

export const metadata = { title: 'Salas · Administração' }

export default async function SalasPage() {
  const supabase = await createServerClient()
  const { data } = await supabase
    .from('salas')
    .select('id, nome, capacidade, descricao, cor, categoria, ativa, ativa_desde, desativada_em')
    .order('nome')
  return <SalasAdmin salas={(data ?? []) as Sala[]} />
}
