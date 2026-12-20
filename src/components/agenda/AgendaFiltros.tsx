'use client'

import { useState } from 'react'
import { addMonths, format, isSameDay, isSameMonth, isToday, startOfMonth } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import { ChevronLeftIcon, ChevronRightIcon, PlusIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { ATALHOS, alternarSala, atalhoData, diasDoMes } from '@/lib/agenda-filtros'
import { selecionarSala } from '@/lib/filtros'
import { agoraSP, horariosVigentes, isDiaAberto, type AgendaView } from '@/lib/reservas/calendar'
import type { HorarioVersao, Sala } from '@/lib/types/domain'
import { cn } from '@/lib/utils'

const SEMANA = ['S', 'T', 'Q', 'Q', 'S', 'S', 'D']

export function AgendaFiltros(props: {
  date: Date
  intervalo: { start: Date; end: Date }
  salas: Sala[]
  filtro: string[]
  horarios: HorarioVersao[]
  fechamentos: string[]
  onFiltro: (ids: string[]) => void
  onIr: (date: Date, view?: AgendaView) => void
  onNova: () => void
}) {
  const [mes, setMes] = useState(() => startOfMonth(props.date))
  const [dataAnterior, setDataAnterior] = useState(props.date)
  // Acompanha a navegação feita pela barra do calendário.
  if (props.date !== dataAnterior) {
    setDataAnterior(props.date)
    if (!isSameMonth(props.date, mes)) setMes(startOfMonth(props.date))
  }

  const todas = props.salas.map((s) => s.id)
  const noIntervalo = (d: Date) => d >= props.intervalo.start && d < props.intervalo.end
  const fechado = (d: Date) => !isDiaAberto(horariosVigentes(props.horarios, d), props.fechamentos, d)

  return (
    <aside className="grid content-start gap-5 rounded-xl border bg-background p-3 shadow-sm">
      <Button onClick={props.onNova} className="w-full">
        <PlusIcon /> Nova reserva
      </Button>

      {/* Minicalendário */}
      <section aria-label="Escolher data" className="grid gap-2">
        <div className="flex items-center justify-between">
          <Button variant="ghost" size="icon-sm" aria-label="Mês anterior" onClick={() => setMes((m) => addMonths(m, -1))}>
            <ChevronLeftIcon />
          </Button>
          <span className="text-sm font-semibold first-letter:uppercase">{format(mes, 'MMMM yyyy', { locale: ptBR })}</span>
          <Button variant="ghost" size="icon-sm" aria-label="Próximo mês" onClick={() => setMes((m) => addMonths(m, 1))}>
            <ChevronRightIcon />
          </Button>
        </div>
        <div className="grid grid-cols-7 gap-0.5 text-center text-xs">
          {SEMANA.map((s, i) => (
            <span key={i} className="py-1 font-medium text-muted-foreground">{s}</span>
          ))}
          {diasDoMes(mes).map((d) => {
            const selecionado = isSameDay(d, props.date)
            return (
              <button
                key={d.toISOString()}
                type="button"
                onClick={() => props.onIr(d)}
                aria-label={format(d, "dd 'de' MMMM", { locale: ptBR })}
                aria-current={selecionado ? 'date' : undefined}
                className={cn(
                  'aspect-square rounded-md tabular-nums transition-colors hover:bg-muted',
                  !isSameMonth(d, mes) && 'text-muted-foreground/50',
                  fechado(d) && 'text-muted-foreground line-through decoration-muted-foreground/40',
                  noIntervalo(d) && !selecionado && 'bg-primary/10',
                  isToday(d) && 'font-bold text-primary',
                  selecionado && 'bg-primary font-semibold text-primary-foreground hover:bg-primary/90',
                )}
              >
                {d.getDate()}
              </button>
            )
          })}
        </div>
      </section>

      {/* Atalhos */}
      <section aria-label="Atalhos de data" className="flex flex-wrap gap-1.5">
        {ATALHOS.map((a) => (
          <Button
            key={a.id}
            variant="outline"
            size="xs"
            onClick={() => {
              const { date, view } = atalhoData(a.id, agoraSP())
              setMes(startOfMonth(date))
              props.onIr(date, view)
            }}
          >
            {a.label}
          </Button>
        ))}
      </section>

      {/* Salas */}
      <section aria-label="Filtrar salas" className="grid gap-2">
        <div className="flex items-center justify-between">
          <span className="text-sm font-semibold">Salas</span>
          <span className="flex gap-2 text-xs">
            <button type="button" className="text-primary hover:underline" onClick={() => props.onFiltro(todas)}>
              Todas
            </button>
            <button type="button" className="text-primary hover:underline" onClick={() => props.onFiltro([])}>
              Nenhuma
            </button>
          </span>
        </div>
        <ul className="grid gap-0.5">
          {props.salas.map((s) => {
            const on = props.filtro.includes(s.id)
            return (
              <li key={s.id} className="group flex items-center gap-2 rounded-md px-1.5 py-1 hover:bg-muted">
                <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-sm">
                  <Checkbox checked={on} onCheckedChange={() => props.onFiltro(alternarSala(props.filtro, todas, s.id))} />
                  <span className="size-2.5 shrink-0 rounded-full" style={{ background: s.cor }} aria-hidden />
                  <span className={cn('truncate', !on && 'text-muted-foreground')}>{s.nome}</span>
                </label>
                <button
                  type="button"
                  onClick={() => props.onFiltro(selecionarSala(props.filtro, todas, s.id))}
                  className="text-xs text-primary transition-opacity hover:underline lg:opacity-0 lg:group-hover:opacity-100 lg:focus-visible:opacity-100"
                >
                  só esta
                </button>
              </li>
            )
          })}
        </ul>
        {props.filtro.length === 0 && <p className="text-xs text-muted-foreground">Nenhuma sala selecionada.</p>}
      </section>
    </aside>
  )
}
