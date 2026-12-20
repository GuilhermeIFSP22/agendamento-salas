'use client'

import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { format, parseISO } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import { formatPercent } from '@/lib/dashboard/periodos'
import { Vazio } from './ChartCard'

export type PontoEvolucao = { periodo: string; ocupacao: number }

/** Linha única da taxa de ocupação ao longo do tempo, com crosshair + tooltip. */
export function Evolucao({ dados, granularidade }: { dados: PontoEvolucao[]; granularidade: 'semana' | 'mes' }) {
  if (dados.length === 0) return <Vazio />
  const rotulo = (p: string) =>
    granularidade === 'mes' ? format(parseISO(p), 'MMM/yy', { locale: ptBR }) : format(parseISO(p), 'dd/MM')
  const pontos = dados.map((d) => ({ periodo: d.periodo, ocupacao: Number(d.ocupacao) }))
  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={pontos} margin={{ top: 8, right: 16, bottom: 0, left: -8 }}>
          <CartesianGrid stroke="var(--viz-grid)" vertical={false} />
          <XAxis dataKey="periodo" tickFormatter={rotulo} tick={{ fontSize: 12, fill: 'var(--viz-text-2)' }} axisLine={false} tickLine={false} />
          <YAxis
            domain={[0, 1]}
            tickFormatter={(v: number) => `${Math.round(v * 100)}%`}
            tick={{ fontSize: 12, fill: 'var(--viz-text-2)' }}
            axisLine={false}
            tickLine={false}
            width={48}
          />
          <Tooltip
            cursor={{ stroke: 'var(--viz-text-2)', strokeDasharray: '3 3' }}
            formatter={(v) => [formatPercent(Number(v)), 'Ocupação']}
            labelFormatter={(l) => (granularidade === 'mes' ? rotulo(String(l)) : `Semana de ${rotulo(String(l))}`)}
            contentStyle={{ borderRadius: 8, fontSize: 12 }}
          />
          <Line
            type="linear"
            dataKey="ocupacao"
            stroke="var(--viz-series-1)"
            strokeWidth={2}
            dot={pontos.length <= 16 ? { r: 4, strokeWidth: 2, stroke: 'var(--viz-surface)', fill: 'var(--viz-series-1)' } : false}
            activeDot={{ r: 5, strokeWidth: 2, stroke: 'var(--viz-surface)' }}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  )
}
