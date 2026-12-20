'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Calendar, dateFnsLocalizer, type SlotInfo, type View } from 'react-big-calendar'
import withDragAndDrop, { type EventInteractionArgs } from 'react-big-calendar/lib/addons/dragAndDrop'
import 'react-big-calendar/lib/css/react-big-calendar.css'
import 'react-big-calendar/lib/addons/dragAndDrop/styles.css'
import { addHours, format, getDay, parse, setHours, startOfDay, startOfWeek } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import { toast } from 'sonner'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { ReservaModal, type ReservaDraft } from './ReservaModal'
import { ReservaPainel } from './ReservaPainel'
import { criarListaView } from './ListaView'
import { atualizarReserva } from '@/app/(app)/agenda/actions'
import { createBrowserClient } from '@/lib/supabase/client'
import {
  agoraSP,
  fromSaoPauloDate,
  gridRange,
  horariosVigentes,
  isDiaAberto,
  toCalendarEvent,
  visibleRange,
  type AgendaView,
  type CalendarEvent,
} from '@/lib/reservas/calendar'
import { canCreateAt, canEditReserva } from '@/lib/reservas/permissions'
import type { Cliente, HorarioVersao, Profile, Reserva, Sala } from '@/lib/types/domain'
import { cn } from '@/lib/utils'
import { selecionarSala } from '@/lib/filtros'
import './agenda.css'

const localizer = dateFnsLocalizer({
  format,
  parse,
  startOfWeek: (d: Date) => startOfWeek(d, { weekStartsOn: 1 }),
  getDay,
  locales: { 'pt-BR': ptBR },
})

const DnDCalendar = withDragAndDrop<CalendarEvent, Sala>(Calendar)

const MESSAGES = {
  today: 'Hoje',
  previous: 'Anterior',
  next: 'Próximo',
  month: 'Mês',
  week: 'Semana',
  day: 'Dia',
  agenda: 'Lista',
  date: 'Data',
  time: 'Horário',
  event: 'Reserva',
  allDay: 'Dia todo',
  noEventsInRange: 'Nenhuma reserva neste período.',
  showMore: (n: number) => `+${n} mais`,
}

const RESERVA_CAMPOS =
  'id, sala_id, cliente_id, titulo, observacoes, inicio, fim, status, criado_por, cancelado_em, cancelado_por, created_at, updated_at'

function upsert(lista: Reserva[], r: Reserva): Reserva[] {
  const sem = lista.filter((x) => x.id !== r.id)
  return r.status === 'confirmada' ? [...sem, r] : sem
}

export function Agenda(props: {
  profile: Pick<Profile, 'id' | 'role'>
  salas: Sala[]
  clientes: Cliente[]
  horarios: HorarioVersao[]
  fechamentos: string[]
  granularidade: number
  dataInicial?: string | null
}) {
  const supabase = useMemo(() => createBrowserClient(), [])
  const salasAtivas = useMemo(() => props.salas.filter((s) => s.ativa), [props.salas])
  const [reservas, setReservas] = useState<Reserva[]>([])
  const [clientes, setClientes] = useState(props.clientes)
  const [view, setView] = useState<AgendaView>('day')
  const [date, setDate] = useState<Date>(() =>
    props.dataInicial ? parse(props.dataInicial, 'yyyy-MM-dd', new Date()) : agoraSP(),
  )
  const [filtro, setFiltro] = useState<string[]>(() => salasAtivas.map((s) => s.id))
  const [draft, setDraft] = useState<ReservaDraft | null>(null)
  const [aberta, setAberta] = useState<Reserva | null>(null)
  const chave = `${view}|${date.toDateString()}`
  const [carregadoPara, setCarregadoPara] = useState<string | null>(null)
  const carregando = carregadoPara !== chave

  // Celular: lista por padrão.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- largura da janela só existe no cliente (evita divergência de hidratação)
    if (window.innerWidth < 768) setView('agenda')
  }, [])

  // Carrega as reservas do período visível.
  useEffect(() => {
    const { start, end } = visibleRange(view, date)
    let vivo = true
    supabase
      .from('reservas')
      .select(RESERVA_CAMPOS)
      .eq('status', 'confirmada')
      .lt('inicio', fromSaoPauloDate(end))
      .gt('fim', fromSaoPauloDate(start))
      .then(({ data, error }) => {
        if (!vivo) return
        setCarregadoPara(`${view}|${date.toDateString()}`)
        if (error) toast.error('Não foi possível carregar as reservas.')
        else setReservas((data ?? []) as Reserva[])
      })
    return () => {
      vivo = false
    }
  }, [supabase, view, date])

  // Tempo real: mudanças feitas por outras pessoas aparecem sem recarregar.
  useEffect(() => {
    const canal = supabase
      .channel('agenda-reservas')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'reservas' }, (payload) => {
        if (payload.eventType === 'DELETE') return
        setReservas((prev) => upsert(prev, payload.new as Reserva))
      })
      .subscribe()
    return () => {
      supabase.removeChannel(canal)
    }
  }, [supabase])

  const agora = new Date()
  const events = useMemo(
    () =>
      reservas
        .filter((r) => filtro.includes(r.sala_id))
        .map((r) => toCalendarEvent(r, props.salas, props.profile, agora)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [reservas, filtro, props.salas, props.profile],
  )
  const resources = useMemo(() => salasAtivas.filter((s) => filtro.includes(s.id)), [salasAtivas, filtro])
  const views = useMemo(
    () => ({ day: true, week: true, month: true, agenda: criarListaView(props.salas, clientes) }),
    [props.salas, clientes],
  )
  const grade = useMemo(() => gridRange(horariosVigentes(props.horarios, date)), [props.horarios, date])

  const salvarMovimento = useCallback(
    async ({ event, start, end, resourceId }: EventInteractionArgs<CalendarEvent>) => {
      if (!event.editable) return
      const antes = event.reserva
      const salaId = (resourceId as string | undefined) ?? antes.sala_id
      const inicio = fromSaoPauloDate(new Date(start))
      const fim = fromSaoPauloDate(new Date(end))
      if (inicio === new Date(antes.inicio).toISOString() && fim === new Date(antes.fim).toISOString() && salaId === antes.sala_id) return
      setReservas((prev) => upsert(prev, { ...antes, inicio, fim, sala_id: salaId })) // otimista
      const res = await atualizarReserva(antes.id, { inicio, fim, sala_id: salaId })
      if (!res.ok) {
        setReservas((prev) => upsert(prev, antes)) // reverte
        toast.error(res.error)
      } else {
        setReservas((prev) => upsert(prev, res.data))
        toast.success('Reserva atualizada')
      }
    },
    [],
  )

  function novaReserva(slot: SlotInfo) {
    const mesDia = view === 'month'
    const inicio = mesDia ? setHours(startOfDay(slot.start), Math.max(grade.min.getHours(), 9)) : slot.start
    const fim = mesDia ? addHours(inicio, 1) : slot.end
    if (!canCreateAt(new Date(fromSaoPauloDate(inicio)), new Date(fromSaoPauloDate(fim)), props.profile.role, new Date())) {
      toast.error('Não é possível criar reservas no passado.')
      return
    }
    const sala = (slot.resourceId as string | undefined) ?? resources[0]?.id ?? salasAtivas[0]?.id
    if (!sala) {
      toast.error('Nenhuma sala ativa cadastrada.')
      return
    }
    setDraft({ sala_id: sala, inicio, fim, titulo: '', cliente_id: null, observacoes: null })
  }

  function editar(r: Reserva) {
    setAberta(null)
    setDraft({
      id: r.id,
      sala_id: r.sala_id,
      inicio: toCalendarEvent(r, props.salas, props.profile, agora).start,
      fim: toCalendarEvent(r, props.salas, props.profile, agora).end,
      titulo: r.titulo,
      cliente_id: r.cliente_id,
      observacoes: r.observacoes,
    })
  }

  const diaFechado = (d: Date) => !isDiaAberto(horariosVigentes(props.horarios, d), props.fechamentos, d)

  const slotForaDoHorario = (d: Date) => {
    if (diaFechado(d)) return true
    const faixa = horariosVigentes(props.horarios, d)[String(d.getDay()) as '0']
    if (!faixa) return true
    const m = d.getHours() * 60 + d.getMinutes()
    const [ah, am] = faixa[0].split(':').map(Number)
    const [fh, fm] = faixa[1].split(':').map(Number)
    return m < ah * 60 + am || m >= fh * 60 + fm
  }

  function filtrarSala(id: string) {
    setFiltro((f) => selecionarSala(f, salasAtivas.map((s) => s.id), id))
  }

  const filtrada = filtro.length < salasAtivas.length

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap gap-1.5">
          {salasAtivas.map((s) => {
            const on = filtro.includes(s.id)
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => filtrarSala(s.id)}
                title={on && filtrada ? 'Clique para mostrar todas as salas' : `Mostrar só ${s.nome}`}
                className={cn(
                  'flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors hover:bg-muted',
                  filtrada && on && 'border-foreground bg-background shadow-sm ring-1 ring-foreground',
                  filtrada && !on && 'text-muted-foreground opacity-60',
                  !filtrada && 'bg-background shadow-sm',
                )}
                aria-pressed={filtrada && on}
              >
                <span className="size-2.5 rounded-full" style={{ background: s.cor }} />
                {s.nome}
              </button>
            )
          })}
          {filtro.length !== salasAtivas.length && (
            <Button variant="ghost" size="xs" onClick={() => setFiltro(salasAtivas.map((s) => s.id))}>
              Mostrar todas
            </Button>
          )}
        </div>
        <div className="ml-auto flex items-center gap-2">
          {carregando && <span className="text-xs text-muted-foreground">Carregando…</span>}
          <Input
            type="date"
            aria-label="Ir para data"
            className="w-40"
            value={format(date, 'yyyy-MM-dd')}
            onChange={(e) => e.target.value && setDate(parse(e.target.value, 'yyyy-MM-dd', new Date()))}
          />
          <Button
            onClick={() => {
              const base = setHours(startOfDay(date), Math.max(grade.min.getHours(), 9))
              novaReserva({ start: base, end: addHours(base, 1), slots: [], action: 'click' })
            }}
          >
            Nova reserva
          </Button>
        </div>
      </div>

      <div className="agenda-wrapper rounded-xl border bg-background p-2 shadow-sm">
        <DnDCalendar
          localizer={localizer}
          culture="pt-BR"
          messages={MESSAGES}
          events={events}
          view={view as View}
          views={views}
          onView={(v) => setView(v as AgendaView)}
          date={date}
          onNavigate={(d) => setDate(d)}
          resources={view === 'day' ? resources : undefined}
          resourceIdAccessor={(s) => s.id}
          resourceTitleAccessor={(s) => s.nome}
          min={grade.min}
          max={grade.max}
          step={props.granularidade}
          timeslots={Math.max(1, Math.round(60 / props.granularidade))}
          scrollToTime={grade.min}
          selectable
          resizable
          popup
          draggableAccessor={(e) => e.editable}
          resizableAccessor={(e) => e.editable}
          onEventDrop={salvarMovimento}
          onEventResize={salvarMovimento}
          onSelectSlot={novaReserva}
          onSelectEvent={(e) => setAberta(e.reserva)}
          eventPropGetter={(e) => ({
            className: cn('agenda-evento', !e.editable && 'agenda-evento--leitura'),
            style: { backgroundColor: e.color, borderColor: e.color },
          })}
          slotPropGetter={(d) => (slotForaDoHorario(d) ? { className: 'agenda-slot--fechado' } : {})}
          dayPropGetter={(d) => (diaFechado(d) ? { className: 'agenda-dia--fechado' } : {})}
          formats={{
            timeGutterFormat: 'HH:mm',
            eventTimeRangeFormat: ({ start, end }) => `${format(start, 'HH:mm')}–${format(end, 'HH:mm')}`,
            agendaTimeRangeFormat: ({ start, end }) => `${format(start, 'HH:mm')}–${format(end, 'HH:mm')}`,
            dayHeaderFormat: (d) => format(d, "EEEE, dd 'de' MMMM", { locale: ptBR }),
            dayFormat: (d) => format(d, 'EEE dd/MM', { locale: ptBR }),
            dayRangeHeaderFormat: ({ start, end }) =>
              `${format(start, "dd 'de' MMM", { locale: ptBR })} – ${format(end, "dd 'de' MMM 'de' yyyy", { locale: ptBR })}`,
            agendaHeaderFormat: ({ start, end }) =>
              `${format(start, 'dd/MM/yyyy')} – ${format(end, 'dd/MM/yyyy')}`,
            agendaDateFormat: (d) => format(d, 'EEE dd/MM', { locale: ptBR }),
          }}
          tooltipAccessor={(e) => {
            const sala = props.salas.find((s) => s.id === e.resourceId)?.nome ?? ''
            return `${e.title} · ${sala}`
          }}
        />
      </div>

      <ReservaModal
        draft={draft}
        onClose={() => setDraft(null)}
        salas={salasAtivas}
        clientes={clientes}
        granularidade={props.granularidade}
        horarios={props.horarios}
        fechamentos={props.fechamentos}
        role={props.profile.role}
        onClienteCriado={(c) => setClientes((l) => [...l, c].sort((a, b) => a.nome.localeCompare(b.nome)))}
        onSaved={(r) => setReservas((prev) => upsert(prev, r))}
      />
      <ReservaPainel
        reserva={aberta}
        editavel={!!aberta && canEditReserva(aberta, props.profile, new Date())}
        role={props.profile.role}
        salas={props.salas}
        clientes={clientes}
        onClose={() => setAberta(null)}
        onEditar={editar}
        onCancelada={(id) => setReservas((prev) => prev.filter((r) => r.id !== id))}
      />
    </div>
  )
}
