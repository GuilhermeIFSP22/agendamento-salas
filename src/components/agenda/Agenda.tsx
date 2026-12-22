'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Calendar, dateFnsLocalizer, type SlotInfo, type View } from 'react-big-calendar'
import withDragAndDrop, { type EventInteractionArgs } from 'react-big-calendar/lib/addons/dragAndDrop'
import 'react-big-calendar/lib/css/react-big-calendar.css'
import 'react-big-calendar/lib/addons/dragAndDrop/styles.css'
import { addHours, format, getDay, parse, setHours, startOfDay, startOfWeek } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import { toast } from 'sonner'
import { MenuIcon, PlusIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ReservaModal, type ReservaDraft } from './ReservaModal'
import { ReservaPainel } from './ReservaPainel'
import { EscopoSerieDialog, type EscopoSerie } from './EscopoSerieDialog'
import { ResumoSerieDialog, type ResumoSerie } from './ResumoSerieDialog'
import { alterarSerieAPartir } from '@/app/(app)/agenda/series-actions'
import { AgendaFiltros } from './AgendaFiltros'
import { EventoPontoMes } from './EventoPontoMes'
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { useTelaPequena } from '@/lib/use-tela-pequena'
import { larguraMinimaGrade } from '@/lib/agenda-mobile'
import { salasVisiveis } from '@/lib/agenda-filtros'
import { criarListaView } from './ListaView'
import { atualizarReserva } from '@/app/(app)/agenda/actions'
import { selecaoBateEmReserva, temConflito } from '@/lib/reservas/conflito'
import { createBrowserClient } from '@/lib/supabase/client'
import {
  agoraSP,
  fromSaoPauloDate,
  gridRange,
  horariosVigentes,
  isDiaAberto,
  toCalendarEvent,
  toOcupadoEvent,
  visibleRange,
  type AgendaView,
  type CalendarEvent,
  type OcupadoRow,
} from '@/lib/reservas/calendar'
import { canCreateAt, canEditReserva } from '@/lib/reservas/permissions'
import { mesclarPedido, PEDIDO_CAMPOS } from '@/lib/cancelamentos/regras'
import { topicoUnico } from '@/lib/realtime'
import type { Cliente, HorarioVersao, PedidoCancelamento, Profile, Reserva, Sala } from '@/lib/types/domain'
import { cn } from '@/lib/utils'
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

/** Intervalo de recarga dos blocos "Ocupado" do profissional (o Realtime não os entrega). */
const RECARGA_OCUPADOS_MS = 30_000

const RESERVA_CAMPOS =
  'id, sala_id, cliente_id, titulo, observacoes, inicio, fim, status, criado_por, cancelado_em, cancelado_por, created_at, updated_at, serie_id, serie_ordem, paciente'

function upsert(lista: Reserva[], r: Reserva): Reserva[] {
  const sem = lista.filter((x) => x.id !== r.id)
  return r.status === 'confirmada' ? [...sem, r] : sem
}

export function Agenda(props: {
  profile: Pick<Profile, 'id' | 'role' | 'cliente_id'>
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
  const [ocupados, setOcupados] = useState<OcupadoRow[]>([])
  const [pedidos, setPedidos] = useState<PedidoCancelamento[]>([])
  const pedidoPorReserva = useMemo(() => new Map(pedidos.map((p) => [p.reserva_id, p])), [pedidos])
  const profissional = props.profile.role === 'profissional'
  const clienteFixo = profissional ? (props.clientes.find((c) => c.id === props.profile.cliente_id) ?? null) : null
  const [clientes, setClientes] = useState(props.clientes)
  const [view, setView] = useState<AgendaView>('day')
  const [date, setDate] = useState<Date>(() =>
    props.dataInicial ? parse(props.dataInicial, 'yyyy-MM-dd', new Date()) : agoraSP(),
  )
  const [marcadas, setMarcadas] = useState<string[]>([])
  const filtro = useMemo(() => salasVisiveis(marcadas, salasAtivas.map((s) => s.id)), [marcadas, salasAtivas])
  const [draft, setDraft] = useState<ReservaDraft | null>(null)
  const [aberta, setAberta] = useState<Reserva | null>(null)
  const [recarga, setRecarga] = useState(0)
  const [resumoSerie, setResumoSerie] = useState<ResumoSerie | null>(null)
  const [movimentoPendente, setMovimentoPendente] = useState<{ antes: Reserva; inicio: string; fim: string; salaId: string } | null>(null)
  const [painelAberto, setPainelAberto] = useState(false)
  const chave = `${view}|${date.toDateString()}`
  const [carregadoPara, setCarregadoPara] = useState<string | null>(null)
  const carregando = carregadoPara !== chave

  // Celular: lista por padrão.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- largura da janela só existe no cliente (evita divergência de hidratação)
    if (window.innerWidth < 768) setView('agenda')
  }, [])

  // Carrega as reservas do período visível (recarga > 0 força recarregar após operações em série).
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
  }, [supabase, view, date, recarga])

  // Profissional: reservas de outras pessoas, sem detalhes, recarregadas periodicamente.
  useEffect(() => {
    if (!profissional) return
    const { start, end } = visibleRange(view, date)
    let vivo = true
    const carregar = () =>
      supabase
        .rpc('agenda_ocupado', { p_de: fromSaoPauloDate(start), p_ate: fromSaoPauloDate(end) })
        .then(({ data, error }) => {
          if (vivo && !error) setOcupados((data ?? []) as OcupadoRow[])
        })
    carregar()
    const timer = setInterval(carregar, RECARGA_OCUPADOS_MS)
    const aoVoltar = () => {
      if (document.visibilityState === 'visible') carregar()
    }
    document.addEventListener('visibilitychange', aoVoltar)
    return () => {
      vivo = false
      clearInterval(timer)
      document.removeEventListener('visibilitychange', aoVoltar)
    }
  }, [supabase, profissional, view, date])

  // Tempo real: mudanças feitas por outras pessoas aparecem sem recarregar.
  useEffect(() => {
    const canal = supabase
      .channel(topicoUnico('agenda-reservas'))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'reservas' }, (payload) => {
        if (payload.eventType === 'DELETE') return
        setReservas((prev) => upsert(prev, payload.new as Reserva))
      })
      .subscribe()
    return () => {
      supabase.removeChannel(canal)
    }
  }, [supabase])

  // Pedidos de cancelamento pendentes (o RLS limita ao que cada perfil pode ver), em tempo real.
  useEffect(() => {
    let vivo = true
    supabase
      .from('cancelamentos_solicitados')
      .select(PEDIDO_CAMPOS)
      .eq('status', 'pendente')
      .then(({ data, error }) => {
        if (vivo && !error) setPedidos((data ?? []) as PedidoCancelamento[])
      })
    const canal = supabase
      .channel(topicoUnico('agenda-cancelamentos'))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'cancelamentos_solicitados' }, (payload) => {
        if (payload.eventType === 'DELETE') return
        const p = payload.new as PedidoCancelamento
        setPedidos((prev) => mesclarPedido(prev, p))
      })
      .subscribe()
    return () => {
      vivo = false
      supabase.removeChannel(canal)
    }
  }, [supabase])

  const agora = new Date()
  const events = useMemo(
    () =>
      reservas
        .filter((r) => filtro.includes(r.sala_id))
        .map((r) => toCalendarEvent(r, props.salas, props.profile, agora, pedidoPorReserva.has(r.id)))
        .concat(ocupados.filter((o) => filtro.includes(o.sala_id)).map(toOcupadoEvent)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [reservas, ocupados, filtro, props.salas, props.profile, pedidoPorReserva],
  )
  const resources = useMemo(() => salasAtivas.filter((s) => filtro.includes(s.id)), [salasAtivas, filtro])
  const views = useMemo(
    () => ({ day: true, week: true, month: true, agenda: criarListaView(props.salas, clientes) }),
    [props.salas, clientes],
  )
  const grade = useMemo(() => gridRange(horariosVigentes(props.horarios, date)), [props.horarios, date])

  const salvarMovimento = useCallback(
    async ({ event, start, end, resourceId }: EventInteractionArgs<CalendarEvent>) => {
      const antes = event.reserva
      if (!event.editable || !antes) return
      const salaId = (resourceId as string | undefined) ?? antes.sala_id
      const inicio = fromSaoPauloDate(new Date(start))
      const fim = fromSaoPauloDate(new Date(end))
      if (inicio === new Date(antes.inicio).toISOString() && fim === new Date(antes.fim).toISOString() && salaId === antes.sala_id) return
      // Recusa já na tela: o bloco nem sai do lugar. O banco continua barrando (acessos simultâneos).
      if (temConflito(events, salaId, new Date(start), new Date(end), event.id)) {
        toast.error('Esse horário já está reservado nesta sala.')
        return
      }
      // Sessão de série: pergunta o alcance antes de mover (o bloco fica no lugar até a escolha).
      if (antes.serie_id) return setMovimentoPendente({ antes, inicio, fim, salaId })
      await moverSessao(antes, inicio, fim, salaId)
    },
    [events],
  )

  async function moverSessao(antes: Reserva, inicio: string, fim: string, salaId: string) {
    setReservas((prev) => upsert(prev, { ...antes, inicio, fim, sala_id: salaId })) // otimista
    const res = await atualizarReserva(antes.id, { inicio, fim, sala_id: salaId })
    if (!res.ok) {
      setReservas((prev) => upsert(prev, antes)) // reverte
      toast.error(res.error)
    } else {
      setReservas((prev) => upsert(prev, res.data))
      toast.success('Reserva atualizada')
    }
  }

  /** Salas em que a seleção na grade pode cair: a coluna da sala (visão Dia) ou todas as exibidas. */
  const salasDaSelecao = (resourceId: unknown) =>
    resourceId ? [resourceId as string] : (resources.length ? resources : salasAtivas).map((s) => s.id)

  function novaReserva(slot: SlotInfo, checarConflito = true) {
    const mesDia = view === 'month'
    const inicio = mesDia ? setHours(startOfDay(slot.start), Math.max(grade.min.getHours(), 9)) : slot.start
    const fim = mesDia ? addHours(inicio, 1) : slot.end
    if (!canCreateAt(new Date(fromSaoPauloDate(inicio)), new Date(fromSaoPauloDate(fim)), props.profile.role, new Date())) {
      toast.error('Não é possível criar reservas no passado.')
      return
    }
    const candidatas = salasDaSelecao(slot.resourceId)
    if (candidatas.length === 0) {
      toast.error('Nenhuma sala ativa cadastrada.')
      return
    }
    // Arrastou (ou clicou) sobre um horário ocupado: nem abre o formulário.
    // No mês e pelo botão "Nova reserva" o formulário já oferece só horários livres.
    if (!mesDia && checarConflito && selecaoBateEmReserva(events, candidatas, inicio, fim)) {
      toast.error('Esse horário já está reservado.')
      return
    }
    setDraft({ sala_id: candidatas[0], inicio, fim, titulo: '', cliente_id: null, observacoes: null })
  }

  function aposSerie(resumo: ResumoSerie | null) {
    setRecarga((n) => n + 1)
    if (resumo) setResumoSerie(resumo)
  }

  async function aplicarMovimento(escopo: EscopoSerie) {
    const m = movimentoPendente
    setMovimentoPendente(null)
    if (!m) return
    if (escopo === 'so-esta') return moverSessao(m.antes, m.inicio, m.fim, m.salaId)
    const minutos = (novo: string, antigo: string) => Math.round((Date.parse(novo) - Date.parse(antigo)) / 60_000)
    // Só o que o arrasto mudou: horário e, se a coluna mudou, a sala. O resto de cada sessão fica como está.
    const res = await alterarSerieAPartir(m.antes.id, {
      ...(m.salaId !== m.antes.sala_id ? { sala_id: m.salaId } : {}),
      deslocInicioMin: minutos(m.inicio, m.antes.inicio),
      deslocFimMin: minutos(m.fim, m.antes.fim),
    })
    if (!res.ok) return void toast.error(res.error)
    const titulo = `${res.data.alteradas} ${res.data.alteradas === 1 ? 'sessão alterada' : 'sessões alteradas'}`
    if (res.data.falhas.length === 0) toast.success(titulo)
    aposSerie(res.data.falhas.length ? { titulo, falhas: res.data.falhas } : null)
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
      serie_id: r.serie_id ?? null,
      paciente: r.paciente ?? null,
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

  function abrirNovaReserva() {
    const base = setHours(startOfDay(date), Math.max(grade.min.getHours(), 9))
    novaReserva({ start: base, end: addHours(base, 1), slots: [], action: 'click' }, false)
  }

  const telaPequena = useTelaPequena()
  const gradeMin = telaPequena ? larguraMinimaGrade(view, resources.length) : null

  const painel = (
    <AgendaFiltros
      date={date}
      intervalo={visibleRange(view, date)}
      salas={salasAtivas}
      marcadas={marcadas}
      horarios={props.horarios}
      fechamentos={props.fechamentos}
      onMarcadas={setMarcadas}
      onIr={(d, v) => {
        setDate(d)
        if (v) setView(v)
        setPainelAberto(false)
      }}
      onNova={abrirNovaReserva}
    />
  )

  if (profissional && salasAtivas.length === 0) {
    return (
      <div className="rounded-xl border bg-card p-8 text-center shadow-sm">
        <p className="font-medium">Nenhuma sala liberada para você ainda</p>
        <p className="mt-1 text-sm text-muted-foreground">Assim que o administrador liberar suas salas, elas aparecem aqui.</p>
      </div>
    )
  }

  return (
    <div className="grid min-w-0 gap-3 lg:grid-cols-[260px_minmax(0,1fr)] lg:items-start">
      <div className="flex items-center gap-2 lg:hidden">
        <Button variant="outline" size="sm" onClick={() => setPainelAberto(true)} aria-expanded={painelAberto}>
          <MenuIcon /> Filtros{marcadas.length ? ` (${marcadas.length} ${marcadas.length === 1 ? 'sala' : 'salas'})` : ''}
        </Button>
        <Button size="sm" className="ml-auto" onClick={abrirNovaReserva}>
          <PlusIcon /> Nova reserva
        </Button>
      </div>
      {/* Celular/tablet: filtros num menu lateral. Computador: painel fixo ao lado. */}
      <Sheet open={painelAberto} onOpenChange={setPainelAberto}>
        <SheetContent side="left" className="w-80 gap-0 overflow-y-auto p-0 lg:hidden">
          <SheetHeader className="border-b p-4">
            <SheetTitle>Filtros da agenda</SheetTitle>
          </SheetHeader>
          <div className="p-3 [&_aside]:border-0 [&_aside]:p-0 [&_aside]:shadow-none">{painel}</div>
        </SheetContent>
      </Sheet>
      <div className="hidden lg:sticky lg:top-4 lg:block">{painel}</div>

      <div className="grid min-w-0 gap-2">
      {carregando && <span className="hidden text-xs text-muted-foreground lg:block">Carregando…</span>}
      <div
        className={cn('agenda-wrapper min-w-0 rounded-xl border bg-card p-2 shadow-sm', telaPequena && 'agenda-wrapper--celular')}
        style={gradeMin ? ({ '--grade-min': `${gradeMin}px` } as React.CSSProperties) : undefined}
      >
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
          resources={view === 'day' && resources.length > 0 ? resources : undefined}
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
          onSelectSlot={(slot) => {
            // Celular, visão Mês: tocar num dia abre o dia (criar reserva fica na visão Dia).
            if (telaPequena && view === 'month') {
              setDate(slot.start)
              return setView('day')
            }
            novaReserva(slot)
          }}
          components={telaPequena ? { month: { event: EventoPontoMes } } : undefined}
          onSelectEvent={(e) => e.reserva && setAberta(e.reserva)}
          eventPropGetter={(e) => ({
            className: cn('agenda-evento', !e.editable && 'agenda-evento--leitura', e.ocupado && 'agenda-evento--ocupado', e.pedidoPendente && 'agenda-evento--pedido'),
            style: { backgroundColor: e.color, borderColor: e.color },
          })}
          slotPropGetter={(d) => (slotForaDoHorario(d) ? { className: 'agenda-slot--fechado' } : {})}
          dayPropGetter={(d) => (diaFechado(d) ? { className: 'agenda-dia--fechado' } : {})}
          formats={{
            timeGutterFormat: 'HH:mm',
            weekdayFormat: (d) => format(d, telaPequena ? 'EEEEE' : 'EEEE', { locale: ptBR }),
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
        clienteFixo={clienteFixo}
        onClienteCriado={(c) => setClientes((l) => [...l, c].sort((a, b) => a.nome.localeCompare(b.nome)))}
        onSaved={(r) => setReservas((prev) => upsert(prev, r))}
        onSerie={aposSerie}
      />
      <ResumoSerieDialog resumo={resumoSerie} onClose={() => setResumoSerie(null)} />
      <EscopoSerieDialog
        aberto={!!movimentoPendente}
        acao="editar"
        onEscolher={aplicarMovimento}
        onVoltar={() => setMovimentoPendente(null)}
      />
      <ReservaPainel
        reserva={aberta}
        editavel={!!aberta && canEditReserva(aberta, props.profile, new Date())}
        role={props.profile.role}
        pedido={aberta ? (pedidoPorReserva.get(aberta.id) ?? null) : null}
        onPedido={(p) => setPedidos((prev) => mesclarPedido(prev, p))}
        salas={props.salas}
        clientes={clientes}
        onClose={() => setAberta(null)}
        onEditar={editar}
        onCancelada={(id) => setReservas((prev) => prev.filter((r) => r.id !== id))}
        onSerie={aposSerie}
      />
    </div>
  )
}
