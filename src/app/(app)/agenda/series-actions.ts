'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { getSessionProfile } from '@/lib/auth/session'
import { mapDbError } from '@/lib/reservas/errors'
import { createServerClient } from '@/lib/supabase/server'
import { serieInputSchema, type SerieInput } from '@/lib/series/schema'
import {
  paramsAlteracao,
  type MudancaSerie,
  parsePuladas,
  parseResultadoAlteracao,
  parseResultadoCancelamento,
  parseResultadoSerie,
  type CriarSerieResult,
  type ResultadoAlteracaoSerie,
  type ResultadoCancelamentoSerie,
} from '@/lib/series/motivos'
import type { ActionResult } from '@/lib/types/domain'

const NAO_LOGADO: ActionResult<never> = { ok: false, error: 'Sua sessão expirou. Entre novamente.' }
const RESPOSTA_INVALIDA: ActionResult<never> = { ok: false, error: 'Não foi possível salvar. Tente novamente.' }
const idSchema = z.uuid()
const motivoSchema = z.string().trim().max(500, 'O motivo pode ter até 500 caracteres.').nullable()
const mudancaSchema = z.object({
  sala_id: z.uuid({ message: 'Sala inválida.' }).optional(),
  titulo: z.string().trim().min(1, 'Informe um título.').max(120, 'Título muito longo (máx. 120).').optional(),
  observacoes: z.string().max(1000, 'Observações muito longas (máx. 1000).').nullable().optional(),
  cliente_id: z.uuid().nullable().optional(),
  paciente: z.string().trim().max(120, 'Nome do paciente muito longo (máx. 120).').nullable().optional(),
  deslocInicioMin: z.number().int('Deslocamento inválido.'),
  deslocFimMin: z.number().int('Deslocamento inválido.'),
})

function primeiroErro(issues: { message: string }[]): string {
  return issues[0]?.message ?? 'Dados inválidos.'
}

function revalidar() {
  revalidatePath('/agenda')
  revalidatePath('/cancelamentos')
}

/** Cria a série; as datas com problema voltam em `puladas`. Sem nenhuma sessão criada, nada fica gravado. */
export async function criarSerie(input: SerieInput): Promise<CriarSerieResult> {
  const profile = await getSessionProfile()
  if (!profile) return NAO_LOGADO
  const parsed = serieInputSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: primeiroErro(parsed.error.issues) }
  const s = parsed.data

  const supabase = await createServerClient()
  const { data, error } = await supabase.rpc('criar_serie', {
    p_sala: s.sala_id,
    p_cliente: s.cliente_id,
    p_titulo: s.titulo,
    p_observacoes: s.observacoes || null,
    p_frequencia: s.frequencia,
    p_data_inicio: s.data_inicio,
    p_data_fim: s.data_fim,
    p_hora_inicio: s.hora_inicio,
    p_hora_fim: s.hora_fim,
    p_intervalo: s.intervalo ?? 1,
    p_unidade: s.frequencia === 'personalizada' ? (s.unidade ?? null) : null,
    p_dias_semana: s.frequencia === 'personalizada' && s.unidade === 'semana' ? (s.dias_semana ?? null) : null,
    p_paciente: s.paciente || null,
    p_ajustes: s.ajustes?.length ? s.ajustes : null,
  })
  if (error) {
    if (error.message?.trim() === 'SERIE_SEM_SESSOES') {
      return { ok: false, error: mapDbError(error), puladas: parsePuladas(error.details) }
    }
    return { ok: false, error: mapDbError(error) }
  }
  const resultado = parseResultadoSerie(data)
  if (!resultado) return RESPOSTA_INVALIDA
  revalidar()
  return { ok: true, data: resultado }
}

/** Cancela esta e as próximas sessões confirmadas; com menos de 24h, vira pedido de cancelamento. */
export async function cancelarSerieAPartir(
  reservaId: string,
  motivo: string | null,
): Promise<ActionResult<ResultadoCancelamentoSerie>> {
  const profile = await getSessionProfile()
  if (!profile) return NAO_LOGADO
  if (!idSchema.safeParse(reservaId).success) return { ok: false, error: 'Reserva inválida.' }
  const m = motivoSchema.safeParse(motivo)
  if (!m.success) return { ok: false, error: primeiroErro(m.error.issues) }

  const supabase = await createServerClient()
  const { data, error } = await supabase.rpc('cancelar_serie_a_partir', { p_reserva: reservaId, p_motivo: m.data || null })
  if (error) return { ok: false, error: mapDbError(error) }
  const resultado = parseResultadoCancelamento(data)
  if (!resultado) return RESPOSTA_INVALIDA
  revalidar()
  return { ok: true, data: resultado }
}

/** Altera esta e as próximas sessões; deslocamentos em minutos viram `interval`. */
export async function alterarSerieAPartir(
  reservaId: string,
  /** Campo ausente = manter o valor de cada sessão; null = limpar (observações/cliente). */
  mudanca: MudancaSerie,
): Promise<ActionResult<ResultadoAlteracaoSerie>> {
  const profile = await getSessionProfile()
  if (!profile) return NAO_LOGADO
  if (!idSchema.safeParse(reservaId).success) return { ok: false, error: 'Reserva inválida.' }
  const parsed = mudancaSchema.safeParse(mudanca)
  if (!parsed.success) return { ok: false, error: primeiroErro(parsed.error.issues) }
  const md = parsed.data

  const supabase = await createServerClient()
  const { data, error } = await supabase.rpc('alterar_serie_a_partir', paramsAlteracao(reservaId, md))
  if (error) return { ok: false, error: mapDbError(error) }
  const resultado = parseResultadoAlteracao(data)
  if (!resultado) return RESPOSTA_INVALIDA
  revalidar()
  return { ok: true, data: resultado }
}
