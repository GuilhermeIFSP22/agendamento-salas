import { toZonedTime } from 'date-fns-tz'
import { requireProfile } from '@/lib/auth/session'
import { createServerClient } from '@/lib/supabase/server'
import { granularidadeEvolucao, parseFiltros } from '@/lib/dashboard/periodos'
import { TZ } from '@/lib/reservas/calendar'
import { ChartCard } from '@/components/dashboard/ChartCard'
import { Evolucao, type PontoEvolucao } from '@/components/dashboard/Evolucao'
import { Filtros } from '@/components/dashboard/Filtros'
import { Heatmap, type CelulaHeatmap } from '@/components/dashboard/Heatmap'
import { KpiCards, type Kpis } from '@/components/dashboard/KpiCards'
import { OcupacaoPorSala, type OcupacaoSala } from '@/components/dashboard/OcupacaoPorSala'
import { RankingClientes, type ClienteRanking } from '@/components/dashboard/RankingClientes'
import '@/components/dashboard/dashboard.css'

export const metadata = { title: 'Dashboard · Salas' }

export default async function DashboardPage(props: PageProps<'/dashboard'>) {
  await requireProfile({ admin: true })
  const filtros = parseFiltros(await props.searchParams, toZonedTime(new Date(), TZ))
  const granularidade = granularidadeEvolucao(filtros.de, filtros.ate)
  const args = { p_de: filtros.de, p_ate: filtros.ate, p_salas: filtros.salas }

  const supabase = await createServerClient()
  const [salas, kpis, porSala, heatmap, evolucao, clientes] = await Promise.all([
    supabase.from('salas').select('id, nome, cor').order('nome'),
    supabase.rpc('dashboard_kpis', args).single(),
    supabase.rpc('ocupacao_por_sala', args),
    supabase.rpc('ocupacao_heatmap', args),
    supabase.rpc('ocupacao_evolucao', { ...args, p_granularidade: granularidade }),
    supabase.rpc('ranking_clientes', { ...args, p_limite: 10 }),
  ])

  const erro = [kpis, porSala, heatmap, evolucao, clientes].find((r) => r.error)?.error
  const vazio: Kpis = { ocupacao_geral: 0, sala_mais_usada: null, pico_dow: null, pico_hora: null, taxa_cancelamento: 0, duracao_media_min: null }

  return (
    <div className="viz-root grid gap-4">
      <div className="flex flex-col gap-1">
        <h1 className="text-xl font-semibold">Dashboard de ocupação</h1>
        <p className="text-sm text-muted-foreground">
          Ocupação = horas reservadas ÷ horas de funcionamento disponíveis (descontados fechamentos e salas inativas).
        </p>
      </div>
      <Filtros filtros={filtros} salas={salas.data ?? []} />
      {erro && <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">Não foi possível carregar os indicadores.</p>}
      <KpiCards k={(kpis.data as Kpis | null) ?? vazio} />
      <div className="grid gap-4 lg:grid-cols-2">
        <ChartCard titulo="Ocupação por sala" descricao="Ranking das salas mais e menos usadas no período">
          <OcupacaoPorSala dados={(porSala.data ?? []) as OcupacaoSala[]} />
        </ChartCard>
        <ChartCard titulo="Mapa de calor" descricao="Ocupação média por dia da semana e hora">
          <Heatmap dados={(heatmap.data ?? []) as CelulaHeatmap[]} />
        </ChartCard>
        <ChartCard titulo="Evolução da ocupação" descricao={granularidade === 'mes' ? 'Por mês' : 'Por semana'}>
          <Evolucao dados={(evolucao.data ?? []) as PontoEvolucao[]} granularidade={granularidade} />
        </ChartCard>
        <ChartCard titulo="Clientes que mais reservam" descricao="Top 10 por horas reservadas">
          <RankingClientes dados={(clientes.data ?? []) as ClienteRanking[]} />
        </ChartCard>
      </div>
    </div>
  )
}
