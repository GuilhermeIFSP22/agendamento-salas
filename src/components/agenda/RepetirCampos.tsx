'use client'

import { RepeatIcon } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { NativeSelect } from '@/components/ui/native-select'
import { dataFimPorSessoes, gerarDatas, limiteFim, previaSerie } from '@/lib/series/datas'
import type { Frequencia } from '@/lib/types/domain'

export type RepetirValor = {
  frequencia: Frequencia | null
  termina: 'sessoes' | 'data'
  sessoes: number
  dataFim: string
}

export const REPETIR_VAZIO: RepetirValor = { frequencia: null, termina: 'sessoes', sessoes: 12, dataFim: '' }

const PADRAO_SESSOES: Record<Frequencia, number> = { semanal: 12, quinzenal: 6, mensal: 6 }

/** Quantas sessões cabem no limite de 6 meses a partir de `dataInicio`. */
export function maxSessoes(f: Frequencia, dataInicio: string): number {
  return gerarDatas(f, dataInicio, limiteFim(dataInicio)).filter((d) => d.existe).length
}

/** Data final efetiva da série (yyyy-MM-dd) ou null se não há repetição/dados incompletos. */
export function fimDaSerie(v: RepetirValor, dataInicio: string): string | null {
  if (!v.frequencia || !dataInicio) return null
  if (v.termina === 'data') return v.dataFim || null
  const n = Math.max(1, Math.min(v.sessoes || 1, maxSessoes(v.frequencia, dataInicio)))
  return dataFimPorSessoes(v.frequencia, dataInicio, n)
}

export function RepetirCampos(props: {
  dataInicio: string
  horaInicio: string
  horaFim: string
  valor: RepetirValor
  onChange: (v: RepetirValor) => void
}) {
  const { valor: v, dataInicio } = props
  const set = (parcial: Partial<RepetirValor>) => props.onChange({ ...v, ...parcial })
  const limite = dataInicio ? limiteFim(dataInicio) : undefined
  const fim = fimDaSerie(v, dataInicio)
  const max = v.frequencia && dataInicio ? maxSessoes(v.frequencia, dataInicio) : 1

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
          <option value="">Não repetir</option>
          <option value="semanal">Toda semana</option>
          <option value="quinzenal">A cada 2 semanas</option>
          <option value="mensal">Todo mês</option>
        </NativeSelect>
      </div>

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
          <p className="text-xs text-muted-foreground" aria-live="polite">
            {fim
              ? previaSerie(v.frequencia, dataInicio, fim, props.horaInicio, props.horaFim)
              : 'Escolha a data final da série.'}
            {' · máximo de 6 meses.'}
          </p>
        </>
      )}
    </div>
  )
}
