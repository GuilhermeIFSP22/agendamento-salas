'use server'

import { revalidatePath } from 'next/cache'
import { createServerClient } from '@/lib/supabase/server'
import { getSessionProfile } from '@/lib/auth/session'
import { clienteRapidoSchema, reservaInputSchema, type ClienteRapidoInput, type ReservaInput } from '@/lib/reservas/schema'
import { mapDbError, SEM_PERMISSAO } from '@/lib/reservas/errors'
import type { ActionResult, Cliente, Reserva } from '@/lib/types/domain'

const CAMPOS = 'id, sala_id, cliente_id, titulo, observacoes, inicio, fim, status, criado_por, cancelado_em, cancelado_por, created_at, updated_at, serie_id, serie_ordem, paciente'
const NAO_LOGADO: ActionResult<never> = { ok: false, error: 'Sua sessão expirou. Entre novamente.' }

function primeiroErro(issues: { message: string }[]): string {
  return issues[0]?.message ?? 'Dados inválidos.'
}

export async function criarReserva(input: ReservaInput): Promise<ActionResult<Reserva>> {
  const profile = await getSessionProfile()
  if (!profile) return NAO_LOGADO
  const parsed = reservaInputSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: primeiroErro(parsed.error.issues) }

  const supabase = await createServerClient()
  const { data, error } = await supabase
    .from('reservas')
    .insert({ ...parsed.data, criado_por: profile.id })
    .select(CAMPOS)
    .single()
  if (error) return { ok: false, error: mapDbError(error) }
  revalidatePath('/agenda')
  return { ok: true, data: data as Reserva }
}

export async function atualizarReserva(id: string, input: Partial<ReservaInput>): Promise<ActionResult<Reserva>> {
  const profile = await getSessionProfile()
  if (!profile) return NAO_LOGADO
  const supabase = await createServerClient()

  const { data: atual } = await supabase.from('reservas').select(CAMPOS).eq('id', id).maybeSingle()
  if (!atual) return { ok: false, error: 'Reserva não encontrada.' }

  const parsed = reservaInputSchema.safeParse({
    sala_id: atual.sala_id,
    cliente_id: atual.cliente_id,
    titulo: atual.titulo,
    observacoes: atual.observacoes,
    inicio: new Date(atual.inicio).toISOString(),
    fim: new Date(atual.fim).toISOString(),
    ...input,
  })
  if (!parsed.success) return { ok: false, error: primeiroErro(parsed.error.issues) }

  const { data, error } = await supabase.from('reservas').update(parsed.data).eq('id', id).select(CAMPOS)
  if (error) return { ok: false, error: mapDbError(error) }
  if (!data || data.length === 0) return { ok: false, error: SEM_PERMISSAO }
  revalidatePath('/agenda')
  return { ok: true, data: data[0] as Reserva }
}

export async function cancelarReserva(id: string): Promise<ActionResult<null>> {
  const profile = await getSessionProfile()
  if (!profile) return NAO_LOGADO
  const supabase = await createServerClient()
  const { data, error } = await supabase
    .from('reservas')
    .update({ status: 'cancelada' })
    .eq('id', id)
    .eq('status', 'confirmada')
    .select('id')
  if (error) return { ok: false, error: mapDbError(error) }
  if (!data || data.length === 0) return { ok: false, error: SEM_PERMISSAO }
  revalidatePath('/agenda')
  return { ok: true, data: null }
}

export async function criarClienteRapido(input: ClienteRapidoInput): Promise<ActionResult<Cliente>> {
  const profile = await getSessionProfile()
  if (!profile) return NAO_LOGADO
  const parsed = clienteRapidoSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: primeiroErro(parsed.error.issues) }
  const supabase = await createServerClient()
  const { data, error } = await supabase
    .from('clientes')
    .insert({ nome: parsed.data.nome, email: parsed.data.email || null, telefone: parsed.data.telefone || null })
    .select('id, nome, documento, email, telefone')
    .single()
  if (error) return { ok: false, error: mapDbError(error) }
  return { ok: true, data: data as Cliente }
}
