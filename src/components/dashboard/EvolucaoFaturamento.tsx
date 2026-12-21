'use client'

import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { format, parseISO } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import { formatMoeda } from '@/lib/dashboard/periodos'
import { Vazio } from './ChartCard'

export type PontoFaturamento = { periodo: string; mensal: number; hora: number }

const compacto = new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 })

/** Barras empilhadas: aluguéis mensais + locações por hora, por semana ou mês. */
export function EvolucaoFaturamento({ dados, granularidade }: { dados: PontoFaturamento[]; granularidade: 'semana' | 'mes' }) {
  if (dados.length === 0) return <Vazio />
  const rotulo = (p: string) =>
    granularidade === 'mes' ? format(parseISO(p), 'MMM/yy', { locale: ptBR }) : format(parseISO(p), 'dd/MM')
  const pontos = dados.map((d) => ({ periodo: d.periodo, mensal: Number(d.mensal), hora: Number(d.hora) }))
  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={pontos} margin={{ top: 8, right: 16, bottom: 0, left: -4 }} barCategoryGap="25%">
          <CartesianGrid stroke="var(--viz-grid)" vertical={false} />
          <XAxis dataKey="periodo" tickFormatter={rotulo} tick={{ fontSize: 12, fill: 'var(--viz-text-2)' }} axisLine={false} tickLine={false} />
          <YAxis
            tickFormatter={(v: number) => `R$ ${compacto.format(v)}`}
            tick={{ fontSize: 12, fill: 'var(--viz-text-2)' }}
            axisLine={false}
            tickLine={false}
            width={64}
          />
          <Tooltip
            cursor={{ fill: 'var(--viz-empty)' }}
            formatter={(v, nome) => [formatMoeda(Number(v)), nome]}
            labelFormatter={(l) => (granularidade === 'mes' ? rotulo(String(l)) : `Semana de ${rotulo(String(l))}`)}
            contentStyle={{ borderRadius: 8, fontSize: 12 }}
          />
          <Legend iconType="circle" iconSize={10} wrapperStyle={{ fontSize: 12, color: 'var(--viz-text)' }} />
          <Bar
            dataKey="mensal"
            name="Aluguéis mensais"
            stackId="fat"
            fill="var(--viz-series-1)"
            stroke="var(--viz-surface)"
            strokeWidth={2}
            isAnimationActive={false}
          />
          <Bar
            dataKey="hora"
            name="Locações por hora"
            stackId="fat"
            fill="var(--viz-series-2)"
            stroke="var(--viz-surface)"
            strokeWidth={2}
            radius={[4, 4, 0, 0]}
            isAnimationActive={false}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}
