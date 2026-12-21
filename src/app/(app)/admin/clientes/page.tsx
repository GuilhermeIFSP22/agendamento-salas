import { createServerClient } from '@/lib/supabase/server'
import { ClientesAdmin, type ClienteLinha } from '@/components/admin/ClientesAdmin'
import { PedidosAcesso, type Pedido } from '@/components/admin/PedidosAcesso'
import type { Sala } from '@/lib/types/domain'

export const metadata = { title: 'Clientes · Administração' }

type Linha = Omit<ClienteLinha, 'ativo' | 'salas'> & {
  profiles: { ativo: boolean } | null
  clientes_salas: { sala_id: string }[]
}

export default async function ClientesPage() {
  const supabase = await createServerClient()
  const [clientes, pedidos, salas] = await Promise.all([
    supabase
      .from('clientes')
      .select('id, nome, documento, email, telefone, profile_id, profiles(ativo), clientes_salas(sala_id)')
      .order('nome'),
    supabase.from('solicitacoes_acesso').select('id, nome, email, telefone, created_at').order('created_at'),
    supabase
      .from('salas')
      .select('id, nome, capacidade, descricao, cor, categoria, ativa, ativa_desde, desativada_em')
      .eq('ativa', true)
      .order('nome'),
  ])

  const linhas: ClienteLinha[] = ((clientes.data ?? []) as unknown as Linha[]).map(({ profiles, clientes_salas, ...c }) => ({
    ...c,
    ativo: profiles?.ativo ?? null,
    salas: clientes_salas.map((x) => x.sala_id),
  }))

  // Pedido cujo e-mail já é de um cliente sem login: a aprovação liga o login a esse cliente.
  const semLogin = new Map(
    linhas.filter((c) => !c.profile_id && c.email).map((c) => [c.email!.toLowerCase(), c.nome] as const),
  )
  const lista: Pedido[] = ((pedidos.data ?? []) as Omit<Pedido, 'cliente_existente'>[]).map((p) => ({
    ...p,
    cliente_existente: semLogin.get(p.email.toLowerCase()) ?? null,
  }))

  return (
    <div className="grid gap-4">
      <PedidosAcesso pedidos={lista} salas={(salas.data ?? []) as Sala[]} />
      <ClientesAdmin clientes={linhas} salas={(salas.data ?? []) as Sala[]} />
    </div>
  )
}
