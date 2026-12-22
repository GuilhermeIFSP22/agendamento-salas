import type { CalendarEvent } from '@/lib/reservas/calendar'

/** Visão Mês no celular: cada reserva vira uma barrinha colorida (o título completo fica acessível). */
export function EventoPontoMes({ event }: { event: CalendarEvent }) {
  return (
    <span className="block h-1.5 w-full rounded-full" style={{ background: event.color }} aria-label={event.title} title={event.title} />
  )
}
