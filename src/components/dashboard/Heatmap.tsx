'use client'

import { useState } from 'react'
import { formatPercent } from '@/lib/dashboard/periodos'
import { Vazio } from './ChartCard'
import { DIAS_CURTOS, DIAS_LONGOS, SEQ_BLUE, corSequencial } from './viz'

export type CelulaHeatmap = { dow: number; hora: number; ocupacao: number }

const ORDEM_DIAS = [1, 2, 3, 4, 5, 6, 0] // segunda primeiro

/** Mapa de calor dia da semana × hora, rampa sequencial azul (claro = pouco uso). */
export function Heatmap({ dados }: { dados: CelulaHeatmap[] }) {
  const [hover, setHover] = useState<CelulaHeatmap | null>(null)
  const [tabela, setTabela] = useState(false)
  if (dados.length === 0) return <Vazio />

  const dias = ORDEM_DIAS.filter((d) => dados.some((c) => c.dow === d))
  const horas = [...new Set(dados.map((c) => c.hora))].sort((a, b) => a - b)
  const valor = (d: number, h: number) => dados.find((c) => c.dow === d && c.hora === h)

  return (
    <div className="grid gap-3">
      {tabela ? (
        <div className="overflow-x-auto">
          <table className="w-full text-xs tabular-nums">
            <thead>
              <tr>
                <th className="p-1 text-left">Dia</th>
                {horas.map((h) => (
                  <th key={h} className="p-1 text-right">{h}h</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {dias.map((d) => (
                <tr key={d} className="border-t">
                  <td className="p-1">{DIAS_CURTOS[d]}</td>
                  {horas.map((h) => {
                    const c = valor(d, h)
                    return <td key={h} className="p-1 text-right">{c ? formatPercent(Number(c.ocupacao)) : '—'}</td>
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="relative overflow-x-auto">
          <div
            className="grid gap-[2px] text-xs"
            style={{ gridTemplateColumns: `2.5rem repeat(${horas.length}, minmax(1.75rem, 1fr))` }}
            onMouseLeave={() => setHover(null)}
          >
            <span />
            {horas.map((h) => (
              <span key={h} className="pb-1 text-center text-muted-foreground">{h}h</span>
            ))}
            {dias.map((d) => (
              <div key={d} className="contents">
                <span className="flex items-center text-muted-foreground">{DIAS_CURTOS[d]}</span>
                {horas.map((h) => {
                  const c = valor(d, h)
                  const x = c ? Number(c.ocupacao) : 0
                  return (
                    <span
                      key={h}
                      className="h-7 rounded-[3px] outline-offset-1 hover:outline-2 hover:outline-foreground"
                      style={{ background: c ? corSequencial(x) : 'transparent' }}
                      onMouseEnter={() => c && setHover(c)}
                      aria-label={c ? `${DIAS_LONGOS[d]} ${h}h: ${formatPercent(x)}` : undefined}
                    />
                  )
                })}
              </div>
            ))}
          </div>
          {hover && (
            <div className="mt-2 text-xs text-muted-foreground" aria-live="polite">
              <strong className="capitalize text-foreground">{DIAS_LONGOS[hover.dow]}</strong>, {hover.hora}h–{hover.hora + 1}h:{' '}
              <strong className="text-foreground">{formatPercent(Number(hover.ocupacao))}</strong> de ocupação média
            </div>
          )}
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <div className="flex items-center gap-2">
          <span>0%</span>
          <span className="h-2.5 w-32 rounded-full" style={{ background: `linear-gradient(to right, ${SEQ_BLUE.join(',')})` }} />
          <span>100%</span>
        </div>
        <button type="button" className="underline-offset-2 hover:underline" onClick={() => setTabela((t) => !t)}>
          {tabela ? 'Ver mapa' : 'Ver dados em tabela'}
        </button>
      </div>
    </div>
  )
}
