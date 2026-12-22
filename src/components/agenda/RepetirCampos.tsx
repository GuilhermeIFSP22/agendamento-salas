'use client'

import { RepeatIcon } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { NativeSelect } from '@/components/ui/native-select'
import { horariosVigentes, isDiaAberto } from '@/lib/reservas/calendar'
import { dataFimPorSessoes, gerarDatas, limiteFim, previaSerie, type Aberto, type RegraSerie } from '@/lib/series/datas'
import type { Frequencia, HorarioVersao, Unidade } from '@/lib/types/domain'
import { cn } from '@/lib/utils'

export type RepetirValor = {
  frequencia: Frequencia | null
  termina: 'sessoes' | 'data'
  sessoes: number
  dataFim: string
  /** Personalizado: "a cada [intervalo] [unidade]" e, em semanas, os dias (0=dom..6=sáb). */
  intervalo: number
  unidade: Unidade
  diasSemana: number[]
}

export const REPETIR_VAZIO: RepetirValor = {
  frequencia: null,
  termina: 'sessoes',
  sessoes: 12,
  dataFim: '',
  intervalo: 1,
  unidade: 'semana',
  diasSemana: [],
}

const OPCOES: { valor: Frequencia | ''; rotulo: string }[] = [
  { valor: '', rotulo: 'Não repetir' },
  { valor: 'diaria', rotulo: 'Todos os dias' },
  { valor: 'semanal', rotulo: 'Toda semana' },
  { valor: 'quinzenal', rotulo: 'A cada 2 semanas' },
  { valor: 'mensal', rotulo: 'Todo mês' },
  { valor: 'anual', rotulo: 'Todos os anos' },
  { valor: 'personalizada', rotulo: 'Personalizado' },
]

const PADRAO_SESSOES: Record<Frequencia, number> = { diaria: 30, semanal: 12, quinzenal: 6, mensal: 6, anual: 2, personalizada: 6 }

// Segunda primeiro, como no calendário.
const DIAS = [
  { dow: 1, curto: 'S', nome: 'segunda' },
  { dow: 2, curto: 'T', nome: 'terça' },
  { dow: 3, curto: 'Q', nome: 'quarta' },
  { dow: 4, curto: 'Q', nome: 'quinta' },
  { dow: 5, curto: 'S', nome: 'sexta' },
  { dow: 6, curto: 'S', nome: 'sábado' },
  { dow: 0, curto: 'D', nome: 'domingo' },
]

/** Regra no formato das funções de datas e da Server Action. */
export function regraDoValor(v: RepetirValor): RegraSerie | null {
  if (!v.frequencia) return null
  if (v.frequencia !== 'personalizada') return { frequencia: v.frequencia }
  return {
    frequencia: 'personalizada',
    intervalo: v.intervalo,
    unidade: v.unidade,
    dias_semana: v.unidade === 'semana' ? v.diasSemana : null,
  }
}

/** Regra completa e válida? (Personalizado em semanas precisa de ao menos um dia.) */
export function regraValida(v: RepetirValor): boolean {
  return !!v.frequencia && !(v.frequencia === 'personalizada' && v.unidade === 'semana' && v.diasSemana.length === 0)
}

/** Dias de funcionamento pelo horário vigente de cada data (sem fechamentos, que viram "datas puladas"). */
export function abertoPorHorario(horarios?: HorarioVersao[]): Aberto {
  if (!horarios?.length) return () => true
  return (data) => {
    const d = new Date(`${data}T12:00:00`)
    return isDiaAberto(horariosVigentes(horarios, d), [], d)
  }
}

/** Quantas sessões cabem no limite de 12 meses a partir de `dataInicio`. */
export function maxSessoes(regra: RegraSerie, dataInicio: string, aberto: Aberto = () => true): number {
  return gerarDatas(regra, dataInicio, limiteFim(dataInicio), aberto).filter((d) => d.existe).length
}

/** Data final efetiva da série (yyyy-MM-dd) ou null se não há repetição/dados incompletos. */
export function fimDaSerie(v: RepetirValor, dataInicio: string, aberto: Aberto = () => true): string | null {
  const regra = regraDoValor(v)
  if (!regra || !dataInicio || !regraValida(v)) return null
  if (v.termina === 'data') return v.dataFim || null
  const max = Math.max(1, maxSessoes(regra, dataInicio, aberto))
  const n = Math.max(1, Math.min(v.sessoes || 1, max))
  return dataFimPorSessoes(regra, dataInicio, n, aberto)
}

export function RepetirCampos(props: {
  dataInicio: string
  horaInicio: string
  horaFim: string
  valor: RepetirValor
  onChange: (v: RepetirValor) => void
  /** Versões do horário de funcionamento (para "Todos os dias"). */
  horarios?: HorarioVersao[]
}) {
  const { valor: v, dataInicio } = props
  const set = (parcial: Partial<RepetirValor>) => props.onChange({ ...v, ...parcial })
  const aberto = abertoPorHorario(props.horarios)
  const regra = regraDoValor(v)
  const limite = dataInicio ? limiteFim(dataInicio) : undefined
  const fim = fimDaSerie(v, dataInicio, aberto)
  const max = regra && dataInicio && regraValida(v) ? Math.max(1, maxSessoes(regra, dataInicio, aberto)) : 1
  const faltaDia = v.frequencia === 'personalizada' && v.unidade === 'semana' && v.diasSemana.length === 0

  function alternarDia(dow: number) {
    const dias = v.diasSemana.includes(dow) ? v.diasSemana.filter((d) => d !== dow) : [...v.diasSemana, dow]
    set({ diasSemana: dias.sort((a, b) => a - b) })
  }

  return (
    <div className="grid gap-3 rounded-lg border border-dashed p-3">
      <div className="grid gap-2">
        <Label htmlFor="repetir" className="flex items-center gap-1.5">
          <RepeatIcon className="size-3.5" /> Repetir
        </Label>
        <NativeSelect
          id="repetir"
          aria-label="Repetir"
          value={v.frequencia ?? ''}
          onChange={(e) => {
            const f = (e.target.value || null) as Frequencia | null
            set({ frequencia: f, sessoes: f ? PADRAO_SESSOES[f] : v.sessoes, dataFim: '' })
          }}
        >
          {OPCOES.map((o) => (
            <option key={o.valor} value={o.valor}>
              {o.rotulo}
            </option>
          ))}
        </NativeSelect>
      </div>

      {v.frequencia === 'personalizada' && (
        <div className="grid gap-2">
          <div className="flex items-center gap-2 text-sm">
            <span>A cada</span>
            <Input
              type="number"
              aria-label="Repetir a cada"
              className="h-7 w-16"
              min={1}
              max={52}
              value={v.intervalo}
              onChange={(e) => set({ intervalo: Math.max(1, Math.min(Number(e.target.value) || 1, 52)) })}
            />
            <NativeSelect
              aria-label="Unidade da repetição"
              className="h-7 w-32"
              value={v.unidade}
              onChange={(e) => set({ unidade: e.target.value as Unidade })}
            >
              <option value="dia">{v.intervalo === 1 ? 'dia' : 'dias'}</option>
              <option value="semana">{v.intervalo === 1 ? 'semana' : 'semanas'}</option>
              <option value="mes">{v.intervalo === 1 ? 'mês' : 'meses'}</option>
            </NativeSelect>
          </div>
          {v.unidade === 'semana' && (
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Dias da semana">
              {DIAS.map((d) => {
                const on = v.diasSemana.includes(d.dow)
                return (
                  <button
                    key={d.dow}
                    type="button"
                    aria-label={d.nome}
                    aria-pressed={on}
                    title={d.nome}
                    onClick={() => alternarDia(d.dow)}
                    className={cn(
                      'size-8 rounded-full border text-xs font-medium transition-colors',
                      on ? 'border-foreground bg-foreground text-background' : 'bg-background hover:bg-muted',
                    )}
                  >
                    {d.curto}
                  </button>
                )
              })}
            </div>
          )}
          {faltaDia && <p className="text-xs text-destructive">Escolha ao menos um dia da semana.</p>}
        </div>
      )}

      {v.frequencia && (
        <>
          <fieldset className="grid gap-2">
            <legend className="mb-1 text-sm font-medium">Termina</legend>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="radio"
                name="termina"
                aria-label="Termina após um número de sessões"
                checked={v.termina === 'sessoes'}
                onChange={() => set({ termina: 'sessoes' })}
              />
              Após
              <Input
                type="number"
                aria-label="Número de sessões"
                className="h-7 w-16"
                min={1}
                max={max}
                disabled={v.termina !== 'sessoes'}
                value={v.sessoes}
                onChange={(e) => set({ sessoes: Math.max(1, Math.min(Number(e.target.value) || 1, max)) })}
              />
              sessões
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="radio"
                name="termina"
                aria-label="Termina em uma data"
                checked={v.termina === 'data'}
                onChange={() => set({ termina: 'data' })}
              />
              Em
              <Input
                type="date"
                aria-label="Data final"
                className="h-7 w-40"
                min={dataInicio}
                max={limite}
                disabled={v.termina !== 'data'}
                value={v.dataFim}
                onChange={(e) => set({ dataFim: e.target.value })}
              />
            </label>
          </fieldset>
          {!faltaDia && regra && (
            <p className="text-xs text-muted-foreground" aria-live="polite">
              {fim ? previaSerie(regra, dataInicio, fim, props.horaInicio, props.horaFim, aberto) : 'Escolha a data final da série.'}
              {' · máximo de 12 meses.'}
            </p>
          )}
        </>
      )}
    </div>
  )
}
