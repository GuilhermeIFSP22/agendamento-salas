'use client'

import { useEffect, useMemo, useState, useTransition } from 'react'
import { format, parse } from 'date-fns'
import { fromZonedTime } from 'date-fns-tz'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { NativeSelect } from '@/components/ui/native-select'
import { Textarea } from '@/components/ui/textarea'
import { ClienteCombobox } from './ClienteCombobox'
import { EscopoSerieDialog, type EscopoSerie } from './EscopoSerieDialog'
import { RepetirCampos, REPETIR_VAZIO, abertoPorHorario, fimDaSerie, regraDoValor, regraValida, type RepetirValor } from './RepetirCampos'
import type { ResumoSerie } from './ResumoSerieDialog'
import { alterarSerieAPartir, criarSerie } from '@/app/(app)/agenda/series-actions'
import { resumoTexto, type FalhaSerie } from '@/lib/series/motivos'
import { FalhasSerieLista } from './FalhasSerieLista'
import { ConflitosSerie } from './ConflitosSerie'
import { conflitosDaSerie, type ConflitoSerie, type OcupadoSala } from '@/lib/series/conflitos'
import { gerarDatas } from '@/lib/series/datas'
import type { AjusteSerie } from '@/lib/series/schema'
import { atualizarReserva, criarReserva } from '@/app/(app)/agenda/actions'
import { createBrowserClient } from '@/lib/supabase/client'
import { TZ, agoraSP, horariosVigentes, isDiaAberto, type OcupadoRow } from '@/lib/reservas/calendar'
import { ocupadosDoDia, opcoesFim, opcoesInicio, paraHora, paraMinutos, type Ocupado } from '@/lib/reservas/disponibilidade'
import type { Cliente, HorarioVersao, Horarios, Reserva, Role, Sala } from '@/lib/types/domain'

export type ReservaDraft = {
  id?: string
  sala_id: string
  inicio: Date // hora da grade (São Paulo)
  fim: Date
  titulo: string
  cliente_id: string | null
  serie_id?: string | null
  observacoes: string | null
  paciente?: string | null
}

type Props = {
  draft: ReservaDraft | null
  onClose: () => void
  salas: Sala[]
  clientes: Cliente[]
  granularidade: number
  horarios: HorarioVersao[]
  fechamentos: string[]
  role: Role
  /** Profissional: o cliente é sempre ele mesmo e não pode ser trocado. */
  clienteFixo?: Cliente | null
  onClienteCriado: (c: Cliente) => void
  onSaved: (r: Reserva) => void
  /** Após criar/alterar uma série: recarrega a agenda e mostra o resumo, se houver datas de fora. */
  onSerie?: (resumo: ResumoSerie | null) => void
}

export function ReservaModal(props: Props) {
  const { draft } = props
  return (
    <Dialog open={!!draft} onOpenChange={(o) => !o && props.onClose()}>
      <DialogContent className="sm:max-w-lg">
        {draft && <Formulario key={draft.id ?? draft.inicio.toISOString()} {...props} draft={draft} />}
      </DialogContent>
    </Dialog>
  )
}

/** Converte data + hora (hora de São Paulo, independente do fuso do navegador) para ISO UTC. */
const isoSP = (data: string, hora: string) => fromZonedTime(`${data}T${hora}:00`, TZ).toISOString()

/** Reservas confirmadas de todas as salas no período (em páginas, para não esbarrar no limite de linhas). */
async function ocupadosNoPeriodo(de: string, ate: string, role: Role): Promise<OcupadoSala[]> {
  const supabase = createBrowserClient()
  const PAGINA = 1000
  const todas: OcupadoSala[] = []
  for (let i = 0; ; i += PAGINA) {
    const { data, error } = await supabase
      .from('reservas')
      .select('sala_id, inicio, fim')
      .eq('status', 'confirmada')
      .lt('inicio', ate)
      .gt('fim', de)
      .order('inicio')
      .range(i, i + PAGINA - 1)
    if (error) throw error
    todas.push(...((data ?? []) as OcupadoSala[]))
    if (!data || data.length < PAGINA) break
  }
  // O profissional só lê as próprias reservas; as dos outros vêm sem detalhes de agenda_ocupado.
  if (role === 'profissional') {
    for (let i = 0; ; i += PAGINA) {
      const { data, error } = await supabase.rpc('agenda_ocupado', { p_de: de, p_ate: ate }).range(i, i + PAGINA - 1)
      if (error) throw error
      todas.push(...((data ?? []) as OcupadoSala[]))
      if (!data || data.length < PAGINA) break
    }
  }
  return todas
}

function Formulario(props: Props & { draft: ReservaDraft }) {
  const { draft } = props
  const [salaId, setSalaId] = useState(draft.sala_id)
  const [data, setData] = useState(format(draft.inicio, 'yyyy-MM-dd'))
  const [inicio, setInicio] = useState(format(draft.inicio, 'HH:mm'))
  const [fim, setFim] = useState(format(draft.fim, 'HH:mm'))
  const [titulo, setTitulo] = useState(draft.titulo)
  const [clienteId, setClienteId] = useState<string | null>(props.clienteFixo?.id ?? draft.cliente_id)
  const [obs, setObs] = useState(draft.observacoes ?? '')
  const [paciente, setPaciente] = useState(draft.paciente ?? '')
  const [erro, setErro] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const [repetir, setRepetir] = useState<RepetirValor>(REPETIR_VAZIO)
  const [semSessoes, setSemSessoes] = useState<FalhaSerie[] | null>(null)
  type EntradaReserva = {
    sala_id: string
    cliente_id: string | null
    titulo: string
    observacoes: string | null
    paciente: string | null
    inicio: string
    fim: string
  }
  const [escopoPendente, setEscopoPendente] = useState<EntradaReserva | null>(null)
  // Série com datas ocupadas na sala escolhida: o formulário dá lugar à tela de conflitos.
  const [conflitos, setConflitos] = useState<{
    lista: ConflitoSerie[]
    input: EntradaReserva
    fimSerie: string
    total: number
    horaInicio: string
    horaFim: string
  } | null>(null)
  const [ocupacao, setOcupacao] = useState<{ chave: string; ocupados: Ocupado[] } | null>(null)

  // Reservas já existentes na sala/dia escolhidos.
  const chave = `${salaId}|${data}`
  useEffect(() => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) return
    let vivo = true
    const supabase = createBrowserClient()
    const de = isoSP(data, '00:00')
    const ate = isoSP(data, '23:59')
    // O profissional só lê as próprias reservas; as dos outros vêm sem detalhes de agenda_ocupado.
    const alheias =
      props.role === 'profissional'
        ? supabase.rpc('agenda_ocupado', { p_de: de, p_ate: ate }).then(({ data: rows }) =>
            ((rows ?? []) as OcupadoRow[])
              .filter((o) => o.sala_id === salaId)
              .map((o) => ({ id: `ocupado-${o.inicio}`, inicio: o.inicio, fim: o.fim, status: 'confirmada' })),
          )
        : Promise.resolve([])
    Promise.all([
      supabase
        .from('reservas')
        .select('id, inicio, fim, status')
        .eq('sala_id', salaId)
        .eq('status', 'confirmada')
        .lt('inicio', ate)
        .gt('fim', de)
        .then(({ data: rows }) => rows ?? []),
      alheias,
    ]).then(([proprias, outras]) => {
      if (vivo) setOcupacao({ chave: `${salaId}|${data}`, ocupados: ocupadosDoDia([...proprias, ...outras], data, draft.id) })
    })
    return () => {
      vivo = false
    }
  }, [salaId, data, draft.id, props.role])

  const carregando = ocupacao?.chave !== chave
  const dia = useMemo(() => parse(data, 'yyyy-MM-dd', new Date()), [data])
  const horariosDia = horariosVigentes(props.horarios, dia)
  const aberto = isDiaAberto(horariosDia, props.fechamentos, dia)
  const faixa = aberto ? ((horariosDia[String(dia.getDay()) as keyof Horarios] as [string, string]) ?? null) : null

  // Só o admin reserva horários que já passaram.
  const hoje = format(agoraSP(), 'yyyy-MM-dd')
  const minimo =
    props.role === 'admin' ? undefined : data < hoje ? 24 * 60 : data === hoje ? paraMinutos(format(agoraSP(), 'HH:mm')) : undefined

  const disp = { faixa, granularidade: props.granularidade, ocupados: carregando ? [] : ocupacao!.ocupados, minimo }
  const inicios = carregando ? [] : opcoesInicio(disp)
  const inicioEf = inicios.includes(inicio) ? inicio : (inicios[0] ?? '')
  const fins = opcoesFim(inicioEf, disp)
  const fimEf = fins.includes(fim) ? fim : (fins[0] ?? '')
  // Aviso só quando o horário vindo da seleção na grade não estava livre.
  const ajustado = !carregando && inicios.length > 0 && inicio === format(draft.inicio, 'HH:mm') && inicioEf !== inicio
  const semHorario = !carregando && inicios.length === 0

  function concluir(r: Reserva) {
    toast.success(draft.id ? 'Reserva atualizada' : 'Reserva criada')
    props.onSaved(r)
    props.onClose()
  }

  /** Antes de criar: se o horário estiver ocupado em alguma data, mostra a tela de conflitos. */
  function verificarSerie(input: EntradaReserva, fimSerie: string) {
    startTransition(async () => {
      const regra = regraDoValor(repetir)!
      const previstas = gerarDatas(regra, data, fimSerie, abertoPorHorario(props.horarios))
        .filter((d) => d.existe)
        .map((d) => d.data)
      // Fechamentos e datas passadas ficam de fora de qualquer jeito: não adianta trocar sala/horário.
      const datas = previstas.filter((d) => !props.fechamentos.includes(d) && (props.role === 'admin' || d >= hoje))
      let lista: ConflitoSerie[] = []
      if (datas.length) {
        try {
          const ocupados = await ocupadosNoPeriodo(isoSP(datas[0], '00:00'), isoSP(datas[datas.length - 1], '23:59'), props.role)
          lista = conflitosDaSerie({
            datas,
            salaId: input.sala_id,
            horaInicio: inicioEf,
            horaFim: fimEf,
            salas: props.salas.filter((s) => s.ativa).map((s) => s.id),
            ocupados,
          })
        } catch {
          // Sem a verificação prévia, o banco ainda pula as datas ocupadas e o resumo mostra quais foram.
          lista = []
        }
      }
      if (lista.length) {
        return setConflitos({ lista, input, fimSerie, total: previstas.length, horaInicio: inicioEf, horaFim: fimEf })
      }
      await gravarSerie(input, fimSerie, inicioEf, fimEf)
    })
  }

  async function gravarSerie(input: EntradaReserva, fimSerie: string, horaInicio: string, horaFim: string, ajustes?: AjusteSerie[]) {
    const res = await criarSerie({
      sala_id: input.sala_id,
      cliente_id: input.cliente_id,
      titulo: input.titulo,
      observacoes: input.observacoes,
      paciente: input.paciente,
      frequencia: repetir.frequencia!,
      intervalo: regraDoValor(repetir)?.intervalo,
      unidade: regraDoValor(repetir)?.unidade ?? null,
      dias_semana: regraDoValor(repetir)?.dias_semana ?? null,
      data_inicio: data,
      data_fim: fimSerie,
      hora_inicio: horaInicio,
      hora_fim: horaFim,
      ajustes,
    })
    if (!res.ok) {
      // Volta ao formulário (sem perder o que foi digitado) e mostra as datas indisponíveis.
      setConflitos(null)
      setErro(res.error)
      setSemSessoes(res.puladas?.length ? res.puladas : null)
      return
    }
    const { criadas, puladas } = res.data
    const titulo = resumoTexto(criadas.length, criadas.length + puladas.length)
    if (puladas.length === 0) toast.success(titulo)
    props.onSerie?.(puladas.length ? { titulo, falhas: puladas } : null)
    props.onClose()
  }

  function aplicarEscopo(escopo: EscopoSerie) {
    const input = escopoPendente!
    setEscopoPendente(null)
    startTransition(async () => {
      if (escopo === 'so-esta') {
        const res = await atualizarReserva(draft.id!, input)
        if (!res.ok) return setErro(res.error)
        return concluir(res.data)
      }
      const minutos = (a: string, b: Date) => Math.round((Date.parse(a) - fromZonedTime(b, TZ).getTime()) / 60_000)
      // Só os campos alterados no formulário; os demais ficam como estão em cada sessão.
      const res = await alterarSerieAPartir(draft.id!, {
        ...(input.sala_id !== draft.sala_id ? { sala_id: input.sala_id } : {}),
        ...(input.titulo !== draft.titulo ? { titulo: input.titulo } : {}),
        ...(input.observacoes !== (draft.observacoes || null) ? { observacoes: input.observacoes } : {}),
        ...(input.paciente !== (draft.paciente || null) ? { paciente: input.paciente } : {}),
        ...(input.cliente_id !== draft.cliente_id ? { cliente_id: input.cliente_id } : {}),
        deslocInicioMin: minutos(input.inicio, draft.inicio),
        deslocFimMin: minutos(input.fim, draft.fim),
      })
      if (!res.ok) return setErro(res.error)
      const titulo = `${res.data.alteradas} ${res.data.alteradas === 1 ? 'sessão alterada' : 'sessões alteradas'}`
      if (res.data.falhas.length === 0) toast.success(titulo)
      props.onSerie?.(res.data.falhas.length ? { titulo, falhas: res.data.falhas } : null)
      props.onClose()
    })
  }

  function salvar(e: React.FormEvent) {
    e.preventDefault()
    if (!inicioEf || !fimEf) return
    setErro(null)
    setSemSessoes(null)
    const input: EntradaReserva = {
      sala_id: salaId,
      cliente_id: props.clienteFixo?.id ?? clienteId,
      titulo,
      observacoes: obs.trim() ? obs : null,
      paciente: paciente.trim() || null,
      inicio: isoSP(data, inicioEf),
      fim: isoSP(data, fimEf),
    }
    if (!draft.id && repetir.frequencia) {
      if (!regraValida(repetir)) return setErro('Escolha ao menos um dia da semana.')
      const fimSerie = fimDaSerie(repetir, data, abertoPorHorario(props.horarios))
      if (!fimSerie) return setErro('Escolha quando a série termina.')
      return verificarSerie(input, fimSerie)
    }
    if (draft.id && draft.serie_id) return setEscopoPendente(input)
    startTransition(async () => {
      const res = draft.id ? await atualizarReserva(draft.id, input) : await criarReserva(input)
      if (!res.ok) return setErro(res.error)
      concluir(res.data)
    })
  }

  // O formulário some e dá lugar à tela de conflitos; "Voltar" traz o formulário de volta como estava.
  if (conflitos) {
    return (
      <ConflitosSerie
        conflitos={conflitos.lista}
        salaId={conflitos.input.sala_id}
        horaInicio={conflitos.horaInicio}
        horaFim={conflitos.horaFim}
        totalSessoes={conflitos.total}
        salas={props.salas}
        horarios={props.horarios}
        granularidade={props.granularidade}
        hoje={hoje}
        minimoHoje={props.role === 'admin' ? undefined : paraMinutos(format(agoraSP(), 'HH:mm'))}
        pending={pending}
        erro={erro}
        onVoltar={() => setConflitos(null)}
        onConfirmar={(ajustes) =>
          startTransition(() => gravarSerie(conflitos.input, conflitos.fimSerie, conflitos.horaInicio, conflitos.horaFim, ajustes))
        }
      />
    )
  }

  return (
    <form onSubmit={salvar} className="grid gap-4">
      <DialogHeader>
        <DialogTitle>{draft.id ? 'Editar reserva' : 'Nova reserva'}</DialogTitle>
      </DialogHeader>

      <div className="grid gap-2">
        <Label htmlFor="titulo">Título</Label>
        <Input id="titulo" autoFocus required maxLength={120} value={titulo} onChange={(e) => setTitulo(e.target.value)} placeholder="Ex.: Reunião com cliente" />
      </div>

      <div className="grid gap-2">
        <Label htmlFor="sala">Sala</Label>
        <NativeSelect id="sala" value={salaId} onChange={(e) => setSalaId(e.target.value)}>
          {props.salas.map((s) => (
            <option key={s.id} value={s.id}>
              {s.nome}
              {s.capacidade ? ` (${s.capacidade} pessoas)` : ''}
            </option>
          ))}
        </NativeSelect>
      </div>

      <div className="grid grid-cols-3 gap-3">
        <div className="grid gap-2">
          <Label htmlFor="data">Data</Label>
          <Input id="data" type="date" required min={props.role === 'admin' ? undefined : hoje} value={data} onChange={(e) => setData(e.target.value)} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="inicio">Início</Label>
          <NativeSelect id="inicio" value={inicioEf} disabled={carregando || semHorario} onChange={(e) => setInicio(e.target.value)}>
            {carregando && <option value="">…</option>}
            {semHorario && <option value="">—</option>}
            {inicios.map((h) => (
              <option key={h}>{h}</option>
            ))}
          </NativeSelect>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="fim">Fim</Label>
          <NativeSelect id="fim" value={fimEf} disabled={carregando || semHorario} onChange={(e) => setFim(e.target.value)}>
            {(carregando || semHorario) && <option value="">{carregando ? '…' : '—'}</option>}
            {fins.map((h) => (
              <option key={h}>{h}</option>
            ))}
          </NativeSelect>
        </div>
      </div>

      <div className="-mt-2 grid gap-1 text-xs text-muted-foreground" aria-live="polite">
        {carregando && <span>Carregando horários livres…</span>}
        {!carregando && !faixa && <span className="text-destructive">A unidade está fechada neste dia.</span>}
        {!carregando && faixa && semHorario && <span className="text-destructive">Não há horários livres nesta sala neste dia.</span>}
        {!carregando && faixa && !semHorario && (
          <span>
            Funcionamento {faixa[0]}–{faixa[1]}
            {ocupacao!.ocupados.length > 0 &&
              ` · Ocupado: ${ocupacao!.ocupados.map((o) => `${paraHora(o.inicio)}–${paraHora(o.fim)}`).join(', ')}`}
          </span>
        )}
        {ajustado && <span className="text-amber-700">O horário selecionado não estava livre; ajustamos para o próximo disponível.</span>}
      </div>

      {/* Profissional: a reserva fica no nome dele (cliente fixo); ele só digita o paciente. */}
      {!props.clienteFixo && (
        <div className="grid gap-2">
          <Label>Cliente</Label>
          <ClienteCombobox clientes={props.clientes} value={clienteId} onChange={setClienteId} onCreated={props.onClienteCriado} />
        </div>
      )}

      <div className="grid gap-2">
        <Label htmlFor="paciente">Paciente</Label>
        <Input
          id="paciente"
          maxLength={120}
          autoComplete="off"
          value={paciente}
          onChange={(e) => setPaciente(e.target.value)}
          placeholder="Nome do paciente (opcional)"
        />
      </div>

      <div className="grid gap-2">
        <Label htmlFor="obs">Observações</Label>
        <Textarea id="obs" rows={3} maxLength={1000} value={obs} onChange={(e) => setObs(e.target.value)} />
      </div>

      {!draft.id && (
        <RepetirCampos
          dataInicio={data}
          horaInicio={inicioEf}
          horaFim={fimEf}
          valor={repetir}
          onChange={setRepetir}
          horarios={props.horarios}
        />
      )}

      {erro && <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{erro}</p>}
      {semSessoes && <FalhasSerieLista falhas={semSessoes} />}

      <EscopoSerieDialog aberto={!!escopoPendente} acao="editar" onEscolher={aplicarEscopo} onVoltar={() => setEscopoPendente(null)} />

      <DialogFooter>
        <Button type="button" variant="outline" onClick={props.onClose}>
          Cancelar
        </Button>
        <Button type="submit" disabled={pending || carregando || !inicioEf || !fimEf}>
          {pending ? 'Salvando…' : 'Salvar'}
        </Button>
      </DialogFooter>
    </form>
  )
}
