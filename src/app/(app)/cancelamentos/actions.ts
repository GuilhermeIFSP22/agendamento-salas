'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { getSessionProfile } from '@/lib/auth/session'
import { mapDbError } from '@/lib/reservas/errors'
import { createServerClient } from '@/lib/supabase/server'
import { PEDIDO_CAMPOS } from '@/lib/cancelamentos/regras'
import type { ActionResult, PedidoCancelamento } from '@/lib/types/domain'

const NAO_LOGADO: ActionResult<never> = { ok: false, error: 'Sua sessão expirou. Entre novamente.' }
const idSchema = z.uuid()
const motivoSchema = z.string().trim().max(500, 'O motivo pode ter até 500 caracteres.').nullable()

function revalidar() {
  revalidatePath('/agenda')
  revalidatePath('/cancelamentos')
}

/** Chama a RPC e devolve o pedido como ficou (a tela atualiza sem depender do Realtime). */
async function chamar(fn: string, args: Record<string, unknown>, pedidoId?: string): Promise<ActionResult<PedidoCancelamento | null>> {
  const profile = await getSessionProfile()
  if (!profile) return NAO_LOGADO
  const supabase = await createServerClient()
  const { data: retorno, error } = await supabase.rpc(fn, args)
  if (error) return { ok: false, error: mapDbError(error) }
  revalidar()
  const id = pedidoId ?? (retorno as string)
  const { data } = await supabase.from('cancelamentos_solicitados').select(PEDIDO_CAMPOS).eq('id', id).single()
  return { ok: true, data: (data ?? null) as unknown as PedidoCancelamento | null }
}

/** Profissional: pede o cancelamento de uma reserva que começa em menos de 24h. */
export async function solicitarCancelamento(reservaId: string, motivo: string | null): Promise<ActionResult<PedidoCancelamento | null>> {
  if (!idSchema.safeParse(reservaId).success) return { ok: false, error: 'Reserva inválida.' }
  const m = motivoSchema.safeParse(motivo)
  if (!m.success) return { ok: false, error: m.error.issues[0]?.message ?? 'Motivo inválido.' }
  return chamar('solicitar_cancelamento', { p_reserva: reservaId, p_motivo: m.data || null })
}

/** Admin (qualquer sala) ou secretária (salas Sublocatário): aceita ou recusa o pedido. */
export async function decidirCancelamento(pedidoId: string, aceitar: boolean, motivo: string | null = null): Promise<ActionResult<PedidoCancelamento | null>> {
  if (!idSchema.safeParse(pedidoId).success) return { ok: false, error: 'Pedido inválido.' }
  const m = motivoSchema.safeParse(motivo)
  if (!m.success) return { ok: false, error: m.error.issues[0]?.message ?? 'Motivo inválido.' }
  return chamar('decidir_cancelamento', { p_pedido: pedidoId, p_aceitar: aceitar, p_motivo: m.data || null }, pedidoId)
}

/** Profissional: desiste do pedido pendente; a reserva segue normal. */
export async function desistirCancelamento(pedidoId: string): Promise<ActionResult<PedidoCancelamento | null>> {
  if (!idSchema.safeParse(pedidoId).success) return { ok: false, error: 'Pedido inválido.' }
  return chamar('desistir_cancelamento', { p_pedido: pedidoId }, pedidoId)
}
