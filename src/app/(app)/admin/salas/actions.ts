'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { comAdmin, detalharAfetadas, type AdminResult } from '@/lib/admin/guard'
import { parseReservasAfetadas } from '@/lib/admin/afetadas'
import { mapDbError } from '@/lib/reservas/errors'

const salaSchema = z.object({
  id: z.uuid().optional(),
  nome: z.string().trim().min(1, 'Informe o nome.').max(80),
  capacidade: z.coerce.number().int().positive('Capacidade deve ser positiva.').nullable(),
  descricao: z.string().trim().max(500).nullable(),
  cor: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Cor inválida.'),
  categoria: z.enum(['locatario', 'sublocatario'], 'Categoria inválida.'),
})

export type SalaInput = z.input<typeof salaSchema>

export async function salvarSala(input: SalaInput): Promise<AdminResult> {
  return comAdmin(async ({ supabase }) => {
    const p = salaSchema.safeParse(input)
    if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? 'Dados inválidos.' }
    const { id, ...dados } = p.data
    const { error } = id
      ? await supabase.from('salas').update(dados).eq('id', id)
      : await supabase.from('salas').insert(dados)
    if (error) return { ok: false, error: mapDbError(error) }
    revalidatePath('/admin/salas')
    revalidatePath('/agenda')
    return { ok: true, data: null }
  })
}

async function rpcComAfetadas(fn: string, args: Record<string, unknown>): Promise<AdminResult> {
  return comAdmin(async ({ supabase }) => {
    const { error } = await supabase.rpc(fn, args)
    if (error) {
      const ids = parseReservasAfetadas(error)
      if (ids) return { ok: false, error: mapDbError(error), afetadas: await detalharAfetadas(supabase, ids) }
      return { ok: false, error: mapDbError(error) }
    }
    revalidatePath('/admin', 'layout')
    revalidatePath('/agenda')
    return { ok: true, data: null }
  })
}

export async function desativarSala(id: string) {
  return rpcComAfetadas('desativar_sala', { p_sala: id })
}

export async function reativarSala(id: string) {
  return rpcComAfetadas('reativar_sala', { p_sala: id })
}

export async function salvarHorario(vigenteDesde: string, horarios: Record<string, [string, string] | null>) {
  return rpcComAfetadas('salvar_horario', { p_vigente_desde: vigenteDesde, p_horarios: horarios })
}

export async function criarFechamento(data: string, motivo: string) {
  return rpcComAfetadas('criar_fechamento', { p_data: data, p_motivo: motivo })
}
