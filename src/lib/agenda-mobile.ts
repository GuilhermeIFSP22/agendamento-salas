import type { AgendaView } from '@/lib/reservas/calendar'

const COLUNA_HORAS = 56
const COLUNA_DIA = 96
const COLUNA_SALA = 112

/**
 * Largura mínima (px) da grade de horários no celular, para as colunas não ficarem
 * espremidas: a grade rola para o lado dentro do cartão. null = cabe sem rolar.
 */
export function larguraMinimaGrade(view: AgendaView, salasNaVisaoDia: number): number | null {
  if (view === 'week') return 7 * COLUNA_DIA + COLUNA_HORAS
  if (view === 'day' && salasNaVisaoDia > 2) return salasNaVisaoDia * COLUNA_SALA + COLUNA_HORAS
  return null
}
