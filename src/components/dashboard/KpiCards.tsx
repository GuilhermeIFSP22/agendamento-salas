import { Card, CardContent } from '@/components/ui/card'
import { formatDuracao, formatPercent } from '@/lib/dashboard/periodos'
import { DIAS_LONGOS } from './viz'

export type Kpis = {
  ocupacao_geral: number
  sala_mais_usada: string | null
  pico_dow: number | null
  pico_hora: number | null
  taxa_cancelamento: number
  duracao_media_min: number | null
}

export function Tile({ label, valor, detalhe }: { label: string; valor: string; detalhe?: string }) {
  return (
    <Card size="sm" className="min-w-0">
      <CardContent className="grid gap-1">
        <span className="text-xs font-medium text-muted-foreground">{label}</span>
        <span className="break-words text-xl font-semibold tabular-nums tracking-tight md:text-2xl">{valor}</span>
        {detalhe && <span className="text-xs text-muted-foreground">{detalhe}</span>}
      </CardContent>
    </Card>
  )
}

export function KpiCards({ k }: { k: Kpis }) {
  const pico =
    k.pico_dow != null && k.pico_hora != null
      ? `${DIAS_LONGOS[k.pico_dow]}, ${String(k.pico_hora).padStart(2, '0')}h–${String(k.pico_hora + 1).padStart(2, '0')}h`
      : '—'
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
      <Tile label="Taxa de ocupação" valor={formatPercent(Number(k.ocupacao_geral))} detalhe="horas reservadas ÷ disponíveis" />
      <Tile label="Sala mais usada" valor={k.sala_mais_usada ?? '—'} />
      <Tile label="Horário de pico" valor={pico} />
      <Tile label="Cancelamentos" valor={formatPercent(Number(k.taxa_cancelamento))} detalhe="das reservas do período" />
      <Tile label="Duração média" valor={formatDuracao(k.duracao_media_min == null ? null : Number(k.duracao_media_min))} />
    </div>
  )
}
