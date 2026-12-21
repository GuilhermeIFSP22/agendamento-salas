'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { comAdmin, type AdminResult } from '@/lib/admin/guard'
import { mapDbError } from '@/lib/reservas/errors'
import { createAdminClient } from '@/lib/supabase/admin'
import { aprovarComCompensacao } from '@/lib/acesso/aprovar'
import { isDemoMode } from '@/lib/demo'

const DEMO = 'Esta ação está desativada no modo demonstração.'
const SALAS = 'Selecione ao menos uma sala.'
const ids = z.array(z.uuid()).min(1, SALAS)

/** Aprova um pedido: envia o convite, cria/liga o cliente e grava as salas liberadas. */
export async function aprovarSolicitacao(id: string, salaIds: string[]): Promise<AdminResult> {
  return comAdmin(async ({ supabase }) => {
    if (isDemoMode()) return { ok: false, error: DEMO }
    const salas = ids.safeParse(salaIds)
    if (!salas.success) return { ok: false, error: SALAS }
    const { data: pedido } = await supabase.from('solicitacoes_acesso').select('id, nome, email').eq('id', id).maybeSingle()
    if (!pedido) return { ok: false, error: 'Este pedido não existe mais.' }
    const { count } = await supabase.from('profiles').select('id', { count: 'exact', head: true }).eq('email', pedido.email) // pedido e Supabase Auth guardam e-mail em minúsculas
    if ((count ?? 0) > 0) return { ok: false, error: 'Já existe um usuário com este e-mail.' }

    const site = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000'
    const admin = createAdminClient()
    const res = await aprovarComCompensacao({
      convidar: async () => {
        const { data, error } = await admin.auth.admin.inviteUserByEmail(pedido.email, {
          data: { nome: pedido.nome },
          redirectTo: `${site}/auth/callback?next=/nova-senha`,
        })
        if (error || !data.user) return { ok: false, error: 'Não foi possível enviar o convite. Tente novamente mais tarde.' }
        return { ok: true, userId: data.user.id }
      },
      vincular: async (userId) => {
        const { error } = await supabase.rpc('aprovar_solicitacao', { p_solicitacao: id, p_profile: userId, p_salas: salas.data })
        return error ? { ok: false, error: mapDbError(error) } : { ok: true }
      },
      remover: async (userId) => {
        const { error } = await admin.auth.admin.deleteUser(userId)
        // Sem isso, sobraria um login órfão que bloqueia novas tentativas com o mesmo e-mail.
        if (error) console.error('aprovarSolicitacao: falha ao remover usuário convidado', userId, error.message)
      },
    })
    if (!res.ok) return res
    revalidatePath('/admin/clientes')
    return { ok: true, data: null }
  })
}

export async function recusarSolicitacao(id: string): Promise<AdminResult> {
  return comAdmin(async ({ supabase }) => {
    const { error } = await supabase.from('solicitacoes_acesso').delete().eq('id', id)
    if (error) return { ok: false, error: mapDbError(error) }
    revalidatePath('/admin/clientes')
    return { ok: true, data: null }
  })
}

/** Quantas reservas futuras do cliente ficariam em salas que deixam de ser liberadas. */
export async function contarReservasFora(clienteId: string, salaIds: string[]): Promise<AdminResult<number>> {
  return comAdmin(async ({ supabase }) => {
    const { data, error } = await supabase.rpc('reservas_futuras_fora', { p_cliente: clienteId, p_salas: salaIds })
    if (error) return { ok: false, error: mapDbError(error) }
    return { ok: true, data: Number(data ?? 0) }
  })
}

export async function salvarSalasCliente(clienteId: string, salaIds: string[]): Promise<AdminResult> {
  return comAdmin(async ({ supabase }) => {
    const salas = ids.safeParse(salaIds)
    if (!salas.success) return { ok: false, error: SALAS }
    const { error } = await supabase.rpc('definir_salas_cliente', { p_cliente: clienteId, p_salas: salas.data })
    if (error) return { ok: false, error: mapDbError(error) }
    revalidatePath('/admin/clientes')
    return { ok: true, data: null }
  })
}

const clienteSchema = z.object({
  id: z.uuid().optional(),
  nome: z.string().trim().min(1, 'Informe o nome.').max(120),
  documento: z.string().trim().max(30).nullable(),
  email: z.email('E-mail inválido.').nullable().or(z.literal('').transform(() => null)),
  telefone: z.string().trim().max(40).nullable(),
})

export type ClienteInput = z.input<typeof clienteSchema>

export async function salvarCliente(input: ClienteInput): Promise<AdminResult> {
  return comAdmin(async ({ supabase }) => {
    const p = clienteSchema.safeParse(input)
    if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? 'Dados inválidos.' }
    const { id, ...dados } = p.data
    const { error } = id
      ? await supabase.from('clientes').update(dados).eq('id', id)
      : await supabase.from('clientes').insert(dados)
    if (error) return { ok: false, error: mapDbError(error) }
    revalidatePath('/admin/clientes')
    return { ok: true, data: null }
  })
}

/** Exclui um cliente sem reservas. Com reservas, a exclusão apagaria o vínculo das análises: bloqueia. */
export async function excluirCliente(id: string): Promise<AdminResult> {
  return comAdmin(async ({ supabase }) => {
    const { count } = await supabase.from('reservas').select('id', { count: 'exact', head: true }).eq('cliente_id', id)
    if ((count ?? 0) > 0) {
      return { ok: false, error: `Este cliente tem ${count} reserva(s) e não pode ser excluído, para preservar o histórico.` }
    }
    const { error } = await supabase.from('clientes').delete().eq('id', id)
    if (error) return { ok: false, error: mapDbError(error) }
    revalidatePath('/admin/clientes')
    return { ok: true, data: null }
  })
}
