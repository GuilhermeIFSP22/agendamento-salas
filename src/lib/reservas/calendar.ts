import { addDays, endOfMonth, endOfWeek, format, startOfDay, startOfMonth, startOfWeek } from 'date-fns'
import { fromZonedTime, toZonedTime } from 'date-fns-tz'
import { canEditReserva } from './permissions'
import type { HorarioVersao, Horarios, Reserva, Role, Sala } from '@/lib/types/domain'

export const TZ = 'America/Sao_Paulo'

/** Instante UTC → Date cuja hora "local" é a hora de São Paulo (para a grade do calendário). */
export function toSaoPauloDate(iso: string | Date): Date {
  return toZonedTime(iso, TZ)
}

/** Date da grade (hora de São Paulo) → instante UTC em ISO. */
export function fromSaoPauloDate(d: Date): string {
  return fromZonedTime(d, TZ).toISOString()
}

/** "Agora" na grade (hora de São Paulo). */
export function agoraSP(): Date {
  return toSaoPauloDate(new Date())
}

export type CalendarEvent = {
  id: string
  title: string
  start: Date
  end: Date
  resourceId: string
  color: string
  editable: boolean
  /** Reserva de outra pessoa exibida sem detalhes (perfil profissional). */
  ocupado: boolean
  /** Há pedido de cancelamento aguardando decisão. */
  pedidoPendente: boolean
  reserva: Reserva | null
}

export function toCalendarEvent(
  r: Reserva,
  salas: Sala[],
  user: { id: string; role: Role; cliente_id: string | null },
  now: Date,
  pedidoPendente = false,
): CalendarEvent {
  const sala = salas.find((s) => s.id === r.sala_id)
  return {
    id: r.id,
    title: `${pedidoPendente ? 'Cancelamento solicitado · ' : ''}${r.titulo}${r.paciente ? ` · ${r.paciente}` : ''}`,
    start: toSaoPauloDate(r.inicio),
    end: toSaoPauloDate(r.fim),
    resourceId: r.sala_id,
    color: sala?.cor ?? '#64748b',
    editable: canEditReserva(r, user, now),
    ocupado: false,
    pedidoPendente,
    reserva: r,
  }
}

export type OcupadoRow = { sala_id: string; inicio: string; fim: string }

/** Bloco "Ocupado": reserva de outra pessoa, sem título, cliente nem ações. */
export function toOcupadoEvent(o: OcupadoRow): CalendarEvent {
  return {
    id: `ocupado-${o.sala_id}-${o.inicio}`,
    title: 'Ocupado',
    start: toSaoPauloDate(o.inicio),
    end: toSaoPauloDate(o.fim),
    resourceId: o.sala_id,
    color: '#94a3b8',
    editable: false,
    ocupado: true,
    pedidoPendente: false,
    reserva: null,
  }
}

const toMin = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number)
  return h * 60 + m
}

/** Limites da grade: menor abertura e maior fechamento da semana (padrão 08–18). */
export function gridRange(horarios: Horarios): { min: Date; max: Date } {
  const faixas = Object.values(horarios).filter((f): f is [string, string] => Array.isArray(f))
  const abre = faixas.length ? Math.min(...faixas.map((f) => toMin(f[0]))) : 8 * 60
  const fecha = faixas.length ? Math.max(...faixas.map((f) => toMin(f[1]))) : 18 * 60
  const base = (m: number) => new Date(1970, 0, 1, Math.floor(m / 60), m % 60)
  return { min: base(abre), max: base(fecha) }
}

/** Versão de horário vigente na data (da grade). */
export function horariosVigentes(versoes: HorarioVersao[], dia: Date): Horarios {
  const d = format(dia, 'yyyy-MM-dd')
  const v = versoes
    .filter((x) => x.vigente_desde <= d)
    .sort((a, b) => (a.vigente_desde < b.vigente_desde ? 1 : -1))[0]
  return v?.horarios ?? {}
}

/** O dia (da grade) está aberto, considerando o horário e os fechamentos (yyyy-MM-dd)? */
export function isDiaAberto(horarios: Horarios, fechamentos: string[], dia: Date): boolean {
  if (fechamentos.includes(format(dia, 'yyyy-MM-dd'))) return false
  const faixa = horarios[String(dia.getDay()) as keyof Horarios]
  return Array.isArray(faixa)
}

export type AgendaView = 'day' | 'week' | 'month' | 'agenda'

/** Intervalo [start, end) da grade (hora de SP) exibido em cada visão. Semana começa na segunda. */
export function visibleRange(view: AgendaView, date: Date): { start: Date; end: Date } {
  const opts = { weekStartsOn: 1 as const }
  switch (view) {
    case 'day':
      return { start: startOfDay(date), end: addDays(startOfDay(date), 1) }
    case 'week':
      return { start: startOfWeek(date, opts), end: addDays(startOfWeek(date, opts), 7) }
    case 'month':
      return {
        start: startOfWeek(startOfMonth(date), opts),
        end: addDays(startOfDay(endOfWeek(endOfMonth(date), opts)), 1),
      }
    case 'agenda':
      return { start: startOfDay(date), end: addDays(startOfDay(date), 30) }
  }
}
