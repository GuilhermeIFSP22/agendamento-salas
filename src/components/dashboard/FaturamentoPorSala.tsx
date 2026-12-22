'use client'

import { useState } from 'react'
import { ROTULO_CATEGORIA } from '@/lib/acesso/categoria'
import { formatMoeda } from '@/lib/dashboard/periodos'
import type { Sala } from '@/lib/types/domain'
import { Vazio } from './ChartCard'

export type FaturamentoSala = {
  sala_id: string
  nome: string
  cor: string
  categoria: Sala['categoria']
  valor: number
}

/** Barras horizontais (uma série, ordenadas por valor), com rótulo direto em R$ e tooltip. */
export function FaturamentoPorSala({ dados }: { dados: FaturamentoSala[] }) {
  const [hover, setHover] = useState<string | null>(null)
  if (dados.length === 0) return <Vazio />
  const max = Math.max(...dados.map((s) => Number(s.valor)), 0)
  return (
    <ul className="grid gap-2.5" role="list">
      {dados.map((s) => {
        const valor = Number(s.valor)
        const frac = max > 0 ? valor / max : 0
        return (
          <li
            key={s.sala_id}
            className="relative grid grid-cols-[5.5rem_1fr_5.5rem] items-center gap-2 text-sm sm:grid-cols-[7.5rem_1fr_6.5rem] sm:gap-3"
            onMouseEnter={() => setHover(s.sala_id)}
            onMouseLeave={() => setHover(null)}
          >
            <span className="flex items-center gap-2 truncate">
              <span className="size-2.5 shrink-0 rounded-full" style={{ background: s.cor }} aria-hidden />
              <span className="truncate">{s.nome}</span>
            </span>
            <span className="relative h-5 rounded-r-[4px] bg-[var(--viz-empty)]">
              <span
                className="absolute inset-y-0 left-0 rounded-r-[4px] transition-[width]"
                style={{ width: `${frac * 100}%`, background: 'var(--viz-series-1)', opacity: hover && hover !== s.sala_id ? 0.55 : 1 }}
              />
              {hover === s.sala_id && (
                <span className="viz-tooltip" style={{ left: `${Math.max(frac * 50, 10)}%`, top: 0 }}>
                  <strong>{s.nome}</strong>
                  <br />
                  {ROTULO_CATEGORIA[s.categoria]} · {s.categoria === 'sublocatario' ? 'por hora' : 'aluguel mensal'}
                </span>
              )}
            </span>
            <span className="text-right text-xs font-medium tabular-nums whitespace-nowrap sm:text-sm">{formatMoeda(valor)}</span>
          </li>
        )
      })}
    </ul>
  )
}
