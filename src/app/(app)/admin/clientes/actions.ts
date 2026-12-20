'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { comAdmin, type AdminResult } from '@/lib/admin/guard'
import { mapDbError } from '@/lib/reservas/errors'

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
