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

/** Salva a sala e devolve o id (para gravar os valores em seguida). */
export async function salvarSala(input: SalaInput): Promise<AdminResult<string>> {
  return comAdmin(async ({ supabase }) => {
    const p = salaSchema.safeParse(input)
    if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? 'Dados inválidos.' }
    const { id, ...dados } = p.data
    const { data, error } = id
      ? await supabase.from('salas').update(dados).eq('id', id).select('id').single()
      : await supabase.from('salas').insert(dados).select('id').single()
    if (error || !data) return { ok: false, error: error ? mapDbError(error) : 'Sala não encontrada.' }
    revalidatePath('/admin/salas')
    revalidatePath('/agenda')
    return { ok: true, data: data.id as string }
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

const valorSchema = z.number('Valor inválido.').finite('Valor inválido.').min(0, 'O valor não pode ser negativo.').max(9_999_999_999.99, 'Valor muito alto.')
const diaSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Data inválida.')

/** Valor por hora (Sublocatário). Nulo remove o valor. */
export async function salvarValorHora(salaId: string, valor: number | null): Promise<AdminResult> {
  return comAdmin(async ({ supabase }) => {
    if (!z.uuid().safeParse(salaId).success) return { ok: false, error: 'Sala inválida.' }
    if (valor == null) {
      const { error } = await supabase.from('salas_valor_hora').delete().eq('sala_id', salaId)
      if (error) return { ok: false, error: mapDbError(error) }
    } else {
      const v = valorSchema.safeParse(valor)
      if (!v.success) return { ok: false, error: v.error.issues[0]?.message ?? 'Valor inválido.' }
      const { error } = await supabase
        .from('salas_valor_hora')
        .upsert({ sala_id: salaId, valor: v.data, atualizado_em: new Date().toISOString() })
      if (error) return { ok: false, error: mapDbError(error) }
    }
    revalidatePath('/admin/salas')
    revalidatePath('/dashboard')
    return { ok: true, data: null }
  })
}

/** Valor mensal (Locatário) válido a partir de uma data. Mesma data substitui o valor. */
export async function salvarValorMensal(salaId: string, vigenteDesde: string, valor: number): Promise<AdminResult> {
  return comAdmin(async ({ supabase, profile }) => {
    if (!z.uuid().safeParse(salaId).success) return { ok: false, error: 'Sala inválida.' }
    const d = diaSchema.safeParse(vigenteDesde)
    if (!d.success) return { ok: false, error: 'Informe a data de início do valor.' }
    const v = valorSchema.safeParse(valor)
    if (!v.success) return { ok: false, error: v.error.issues[0]?.message ?? 'Valor inválido.' }
    const { error } = await supabase
      .from('salas_valores_mensais')
      .upsert({ sala_id: salaId, vigente_desde: d.data, valor: v.data, criado_por: profile.id }, { onConflict: 'sala_id,vigente_desde' })
    if (error) return { ok: false, error: mapDbError(error) }
    revalidatePath('/admin/salas')
    revalidatePath('/dashboard')
    return { ok: true, data: null }
  })
}

export async function excluirValorMensal(id: string): Promise<AdminResult> {
  return comAdmin(async ({ supabase }) => {
    if (!z.uuid().safeParse(id).success) return { ok: false, error: 'Valor inválido.' }
    const { error } = await supabase.from('salas_valores_mensais').delete().eq('id', id)
    if (error) return { ok: false, error: mapDbError(error) }
    revalidatePath('/admin/salas')
    revalidatePath('/dashboard')
    return { ok: true, data: null }
  })
}