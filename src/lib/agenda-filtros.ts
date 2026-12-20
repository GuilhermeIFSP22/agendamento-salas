import { addDays, addWeeks, endOfMonth, endOfWeek, startOfDay, startOfMonth, startOfWeek } from 'date-fns'
import type { AgendaView } from '@/lib/reservas/calendar'

const SEG = { weekStartsOn: 1 as const }

/** Dias exibidos no minicalendário do mês de `ref`: semanas completas, começando na segunda. */
export function diasDoMes(ref: Date): Date[] {
  const ini = startOfWeek(startOfMonth(ref), SEG)
  const fim = endOfWeek(endOfMonth(ref), SEG)
  const out: Date[] = []
  for (let d = ini; d <= fim; d = addDays(d, 1)) out.push(d)
  return out
}

export type Atalho = 'hoje' | 'amanha' | 'semana' | 'proxima-semana' | 'mes'

export const ATALHOS: { id: Atalho; label: string }[] = [
  { id: 'hoje', label: 'Hoje' },
  { id: 'amanha', label: 'Amanhã' },
  { id: 'semana', label: 'Esta semana' },
  { id: 'proxima-semana', label: 'Próxima semana' },
  { id: 'mes', label: 'Este mês' },
]

/** Data e visão de cada atalho (`hoje` = data atual em São Paulo). */
export function atalhoData(atalho: Atalho, hoje: Date): { date: Date; view: AgendaView } {
  const h = startOfDay(hoje)
  switch (atalho) {
    case 'amanha':
      return { date: addDays(h, 1), view: 'day' }
    case 'semana':
      return { date: h, view: 'week' }
    case 'proxima-semana':
      return { date: startOfWeek(addWeeks(h, 1), SEG), view: 'week' }
    case 'mes':
      return { date: h, view: 'month' }
    case 'hoje':
    default:
      return { date: h, view: 'day' }
  }
}

/** Marca/desmarca uma sala mantendo a ordem original da lista de salas. */
export function alternarSala(selecionadas: string[], todas: string[], id: string): string[] {
  const set = new Set(selecionadas)
  if (set.has(id)) set.delete(id)
  else set.add(id)
  return todas.filter((s) => set.has(s))
}

/** Salas exibidas: as marcadas (na ordem da lista) ou todas, se nenhuma estiver marcada. */
export function salasVisiveis(marcadas: string[], todas: string[]): string[] {
  return marcadas.length ? todas.filter((s) => marcadas.includes(s)) : [...todas]
}
