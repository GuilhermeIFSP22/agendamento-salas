'use client'

import { useState } from 'react'
import { formatPercent } from '@/lib/dashboard/periodos'
import { Vazio } from './ChartCard'

export type OcupacaoSala = {
  sala_id: string
  nome: string
  cor: string
  horas_reservadas: number
  horas_disponiveis: number
  ocupacao: number
}

const h = (x: number) => `${Number(x).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} h`

/** Barras horizontais (uma série, ordenadas = ranking de salas), com rótulo direto e tooltip. */
export function OcupacaoPorSala({ dados }: { dados: OcupacaoSala[] }) {
  const [hover, setHover] = useState<string | null>(null)
  if (dados.length === 0) return <Vazio />
  return (
    <ul className="grid gap-2.5" role="list">
      {dados.map((s) => {
        const pct = Math.max(0, Math.min(1, Number(s.ocupacao)))
        return (
          <li
            key={s.sala_id}
            className="relative grid grid-cols-[6rem_1fr_3rem] items-center gap-2 text-sm sm:grid-cols-[7.5rem_1fr_3.5rem] sm:gap-3"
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
                style={{ width: `${pct * 100}%`, background: 'var(--viz-series-1)', opacity: hover && hover !== s.sala_id ? 0.55 : 1 }}
              />
              {hover === s.sala_id && (
                <span className="viz-tooltip" style={{ left: `${Math.max(pct * 50, 10)}%`, top: 0 }}>
                  <strong>{s.nome}</strong>
                  <br />
                  {h(s.horas_reservadas)} de {h(s.horas_disponiveis)} disponíveis
                </span>
              )}
            </span>
            <span className="text-right font-medium tabular-nums">{formatPercent(pct)}</span>
          </li>
        )
      })}
    </ul>
  )
}
