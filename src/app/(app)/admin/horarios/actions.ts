'use server'

import { revalidatePath } from 'next/cache'
import { comAdmin, type AdminResult } from '@/lib/admin/guard'
import { mapDbError } from '@/lib/reservas/errors'

export async function removerFechamento(id: string): Promise<AdminResult> {
  return comAdmin(async ({ supabase }) => {
    const { error } = await supabase.from('fechamentos').delete().eq('id', id)
    if (error) return { ok: false, error: mapDbError(error) }
    revalidatePath('/admin/horarios')
    return { ok: true, data: null }
  })
}

export async function salvarGranularidade(min: number): Promise<AdminResult> {
  return comAdmin(async ({ supabase }) => {
    if (![15, 30, 60].includes(min)) return { ok: false, error: 'Granularidade inválida.' }
    const { error } = await supabase.from('configuracoes').update({ granularidade_min: min }).eq('id', 1)
    if (error) return { ok: false, error: mapDbError(error) }
    revalidatePath('/admin/horarios')
    return { ok: true, data: null }
  })
}
