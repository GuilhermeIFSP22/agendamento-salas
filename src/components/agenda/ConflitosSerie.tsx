'use client'

import { useState } from 'react'
import { format, parseISO } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import { AlertTriangleIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { NativeSelect } from '@/components/ui/native-select'
import { horariosVigentes, isDiaAberto } from '@/lib/reservas/calendar'
import { opcoesFim, opcoesInicio, paraHora, type DisponibilidadeInput } from '@/lib/reservas/disponibilidade'
import { horarioAlternativo, type ConflitoSerie } from '@/lib/series/conflitos'
import type { AjusteSerie } from '@/lib/series/schema'
import type { HorarioVersao, Horarios, Sala } from '@/lib/types/domain'

type Escolha =
  | { tipo: 'sala'; salaId: string }
  | { tipo: 'horario'; inicio: string; fim: string }
  | { tipo: 'pular' }

/** Faixa de funcionamento da data (null se fechado). */
function faixaDoDia(horarios: HorarioVersao[], data: string): [string, string] | null {
  const dia = new Date(`${data}T12:00:00`)
  const h = horariosVigentes(horarios, dia)
  if (!isDiaAberto(h, [], dia)) return null
  return (h[String(dia.getDay()) as keyof Horarios] as [string, string]) ?? null
}

/**
 * Tela que substitui o formulário quando o horário da série está ocupado em algumas datas
 * na sala escolhida: cada uma pode ir para outra sala livre, mudar de horário ou ficar de fora.
 */
export function ConflitosSerie(props: {
  conflitos: ConflitoSerie[]
  salaId: string
  horaInicio: string
  horaFim: string
  totalSessoes: number
  salas: Sala[]
  horarios: HorarioVersao[]
  granularidade: number
  /** Minuto mínimo de hoje (usuário não-admin) — evita oferecer horário que já passou. */
  hoje: string
  minimoHoje?: number
  pending: boolean
  erro: string | null
  onVoltar: () => void
  onConfirmar: (ajustes: AjusteSerie[]) => void
}) {
  const nomeSala = (id: string) => props.salas.find((s) => s.id === id)?.nome ?? 'Sala'

  // Disponibilidade da sala escolhida em cada data, para oferecer outro horário.
  const disps: Record<string, DisponibilidadeInput> = Object.fromEntries(
    props.conflitos.map((c) => [
      c.data,
      {
        faixa: faixaDoDia(props.horarios, c.data),
        granularidade: props.granularidade,
        ocupados: c.ocupadosSala,
        minimo: c.data === props.hoje ? props.minimoHoje : undefined,
      },
    ]),
  )

  const [escolhas, setEscolhas] = useState<Record<string, Escolha>>(() =>
    Object.fromEntries(
      props.conflitos.map((c) => {
        if (c.salasLivres.length) return [c.data, { tipo: 'sala', salaId: c.salasLivres[0] }]
        const alt = horarioAlternativo(disps[c.data], props.horaInicio, props.horaFim)
        return [c.data, alt ? { tipo: 'horario', ...alt } : { tipo: 'pular' }]
      }),
    ),
  )
  const set = (data: string, e: Escolha) => setEscolhas((atual) => ({ ...atual, [data]: e }))

  function mudarTipo(c: ConflitoSerie, tipo: Escolha['tipo']) {
    if (tipo === 'sala') return set(c.data, { tipo, salaId: c.salasLivres[0] })
    if (tipo === 'horario') {
      const alt = horarioAlternativo(disps[c.data], props.horaInicio, props.horaFim)
      return set(c.data, alt ? { tipo, ...alt } : { tipo: 'pular' })
    }
    set(c.data, { tipo: 'pular' })
  }

  function confirmar() {
    const ajustes = props.conflitos.flatMap<AjusteSerie>((c) => {
      const e = escolhas[c.data]
      if (e.tipo === 'sala') return [{ data: c.data, sala_id: e.salaId }]
      if (e.tipo === 'horario') return [{ data: c.data, hora_inicio: e.inicio, hora_fim: e.fim }]
      return []
    })
    props.onConfirmar(ajustes)
  }

  const pulando = Object.values(escolhas).filter((e) => e.tipo === 'pular').length
  const criadas = props.totalSessoes - pulando

  return (
    <div className="grid gap-4">
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <AlertTriangleIcon className="size-4 text-amber-600" />
          Horário indisponível em {props.conflitos.length === 1 ? '1 data' : `${props.conflitos.length} datas`}
        </DialogTitle>
        <DialogDescription>
          Em {nomeSala(props.salaId)}, o horário {props.horaInicio}–{props.horaFim} já está ocupado nas datas abaixo. Escolha outra sala
          livre ou outro horário só para essas datas; as demais sessões ficam como estão.
        </DialogDescription>
      </DialogHeader>

      <ul className="grid max-h-[50vh] gap-2 overflow-y-auto pr-1">
        {props.conflitos.map((c) => {
          const e = escolhas[c.data]
          const disp = disps[c.data]
          const inicios = opcoesInicio(disp)
          const fins = e.tipo === 'horario' ? opcoesFim(e.inicio, disp) : []
          const ocupadoTxt = c.ocupadosSala.map((o) => `${paraHora(o.inicio)}–${paraHora(o.fim)}`).join(', ')
          const id = `conflito-${c.data}`
          return (
            <li key={c.data} className="grid gap-2 rounded-md border p-3 text-sm">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                <span className="font-medium tabular-nums first-letter:uppercase">
                  {format(parseISO(c.data), "EEEE, dd/MM/yyyy", { locale: ptBR })}
                </span>
                <span className="text-xs text-muted-foreground">Ocupado: {ocupadoTxt}</span>
              </div>

              <div className="grid gap-2 sm:grid-cols-[10rem_1fr]">
                <div className="grid gap-1">
                  <Label htmlFor={`${id}-acao`} className="text-xs">
                    O que fazer
                  </Label>
                  <NativeSelect id={`${id}-acao`} value={e.tipo} onChange={(ev) => mudarTipo(c, ev.target.value as Escolha['tipo'])}>
                    {c.salasLivres.length > 0 && <option value="sala">Outra sala</option>}
                    {inicios.length > 0 && <option value="horario">Outro horário</option>}
                    <option value="pular">Pular esta data</option>
                  </NativeSelect>
                </div>

                {e.tipo === 'sala' && (
                  <div className="grid gap-1">
                    <Label htmlFor={`${id}-sala`} className="text-xs">
                      Sala livre às {props.horaInicio}–{props.horaFim}
                    </Label>
                    <NativeSelect id={`${id}-sala`} value={e.salaId} onChange={(ev) => set(c.data, { tipo: 'sala', salaId: ev.target.value })}>
                      {c.salasLivres.map((s) => (
                        <option key={s} value={s}>
                          {nomeSala(s)}
                        </option>
                      ))}
                    </NativeSelect>
                  </div>
                )}

                {e.tipo === 'horario' && (
                  <div className="grid grid-cols-2 gap-2">
                    <div className="grid gap-1">
                      <Label htmlFor={`${id}-ini`} className="text-xs">
                        Início
                      </Label>
                      <NativeSelect
                        id={`${id}-ini`}
                        value={e.inicio}
                        onChange={(ev) => {
                          const ini = ev.target.value
                          const fs = opcoesFim(ini, disp)
                          set(c.data, { tipo: 'horario', inicio: ini, fim: fs.includes(e.fim) ? e.fim : (fs[0] ?? '') })
                        }}
                      >
                        {inicios.map((h) => (
                          <option key={h}>{h}</option>
                        ))}
                      </NativeSelect>
                    </div>
                    <div className="grid gap-1">
                      <Label htmlFor={`${id}-fim`} className="text-xs">
                        Fim
                      </Label>
                      <NativeSelect
                        id={`${id}-fim`}
                        value={e.fim}
                        onChange={(ev) => set(c.data, { tipo: 'horario', inicio: e.inicio, fim: ev.target.value })}
                      >
                        {fins.map((h) => (
                          <option key={h}>{h}</option>
                        ))}
                      </NativeSelect>
                    </div>
                  </div>
                )}

                {e.tipo === 'pular' && (
                  <p className="self-end pb-2 text-xs text-muted-foreground">
                    {c.salasLivres.length === 0 && inicios.length === 0
                      ? 'Nenhuma sala ou horário livre neste dia: a data fica de fora.'
                      : 'A data fica de fora da série.'}
                  </p>
                )}
              </div>
            </li>
          )
        })}
      </ul>

      <p className="text-xs text-muted-foreground">
        {criadas} de {props.totalSessoes} {props.totalSessoes === 1 ? 'sessão será criada' : 'sessões serão criadas'}.
      </p>

      {props.erro && <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{props.erro}</p>}

      <DialogFooter>
        <Button type="button" variant="outline" disabled={props.pending} onClick={props.onVoltar}>
          Voltar
        </Button>
        <Button type="button" disabled={props.pending || criadas === 0} onClick={confirmar}>
          {props.pending ? 'Salvando…' : 'Criar série'}
        </Button>
      </DialogFooter>
    </div>
  )
}
