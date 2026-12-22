'use client'

import { addDays, differenceInMinutes, format, isToday, startOfDay } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import { CalendarXIcon, LockIcon, UserIcon, RepeatIcon } from 'lucide-react'
import type { NavigateAction } from 'react-big-calendar'
import { agruparPorDia } from '@/lib/reservas/lista'
import { formatDuracao } from '@/lib/dashboard/periodos'
import { agoraSP, type CalendarEvent } from '@/lib/reservas/calendar'
import type { Cliente, Sala } from '@/lib/types/domain'

const DIAS = 30

type ViewProps = { events: CalendarEvent[]; date: Date; onSelectEvent?: (e: CalendarEvent) => void }

/** Visão "Lista" da agenda: próximos 30 dias agrupados por dia, com sala, cliente e horário em destaque. */
export function criarListaView(salas: Sala[], clientes: Cliente[]) {
  function ListaView({ events, date, onSelectEvent }: ViewProps) {
    const inicio = startOfDay(date)
    const fim = addDays(inicio, DIAS)
    const grupos = agruparPorDia(events.filter((e) => e.end > inicio && e.start < fim))

    if (grupos.length === 0) {
      return (
        <div className="flex flex-col items-center gap-2 py-16 text-center text-muted-foreground">
          <CalendarXIcon className="size-8" />
          <p className="text-sm">Nenhuma reserva entre {format(inicio, 'dd/MM')} e {format(addDays(fim, -1), 'dd/MM')}.</p>
        </div>
      )
    }

    return (
      <div className="max-h-[70vh] overflow-y-auto pr-1">
        {grupos.map((g) => (
          <section key={g.dia} className="mb-4">
            <header className="sticky top-0 z-10 flex items-baseline gap-2 border-b bg-background/95 py-2 backdrop-blur">
              <h3 className="text-sm font-semibold first-letter:uppercase">
                {format(g.data, "EEEE, dd 'de' MMMM", { locale: ptBR })}
              </h3>
              {isToday(g.data) && (
                <span className="rounded-full bg-primary px-2 py-0.5 text-[10px] font-semibold uppercase text-primary-foreground">Hoje</span>
              )}
              <span className="ml-auto text-xs text-muted-foreground">
                {g.eventos.length} {g.eventos.length === 1 ? 'reserva' : 'reservas'}
              </span>
            </header>
            <ul className="mt-2 grid gap-2">
              {g.eventos.map((e) => {
                const sala = salas.find((s) => s.id === e.resourceId)
                const cliente = clientes.find((c) => c.id === e.reserva?.cliente_id)
                return (
                  <li key={e.id}>
                    <button
                      type="button"
                      onClick={() => onSelectEvent?.(e)}
                      className="group flex w-full items-stretch gap-3 rounded-lg border bg-background p-3 text-left transition-colors hover:bg-muted/60 focus-visible:outline-2 focus-visible:outline-ring"
                    >
                      <span className="w-1 shrink-0 rounded-full" style={{ background: e.color }} aria-hidden />
                      <span className="flex w-24 shrink-0 flex-col">
                        <span className="text-sm font-semibold tabular-nums">
                          {format(e.start, 'HH:mm')}–{format(e.end, 'HH:mm')}
                        </span>
                        <span className="text-xs text-muted-foreground">{formatDuracao(differenceInMinutes(e.end, e.start))}</span>
                      </span>
                      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <span className="flex items-center gap-1.5 truncate font-medium">
                          {e.title}
                          {e.reserva?.serie_id && <RepeatIcon className="size-3.5 shrink-0 text-muted-foreground" aria-label="Faz parte de uma série" />}
                        </span>
                        <span className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                          <span className="flex items-center gap-1.5">
                            <span className="size-2 rounded-full" style={{ background: e.color }} aria-hidden />
                            {sala?.nome ?? 'Sala'}
                          </span>
                          {cliente && (
                            <span className="flex items-center gap-1">
                              <UserIcon className="size-3" />
                              {cliente.nome}
                            </span>
                          )}
                        </span>
                      </span>
                      {!e.editable && (
                        <span className="flex items-center text-muted-foreground" title="Somente leitura">
                          <LockIcon className="size-3.5" />
                        </span>
                      )}
                    </button>
                  </li>
                )
              })}
            </ul>
          </section>
        ))}
      </div>
    )
  }

  ListaView.navigate = (date: Date, action: NavigateAction) => {
    if (action === 'PREV') return addDays(date, -DIAS)
    if (action === 'NEXT') return addDays(date, DIAS)
    if (action === 'TODAY') return agoraSP()
    return date
  }
  ListaView.title = (date: Date) =>
    `${format(startOfDay(date), 'dd/MM/yyyy')} – ${format(addDays(startOfDay(date), DIAS - 1), 'dd/MM/yyyy')}`
  ListaView.range = (date: Date) => Array.from({ length: DIAS }, (_, i) => addDays(startOfDay(date), i))

  return ListaView
}
