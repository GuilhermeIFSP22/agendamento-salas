import { formatMoeda } from '@/lib/dashboard/periodos'
import { Tile } from './KpiCards'

export type KpisFin = {
  faturamento_total: number
  faturamento_mensal: number
  faturamento_hora: number
  receita_perdida: number
  receita_por_hora_reservada: number | null
  reservas_sem_valor: number
  salas_sem_valor: number
}

export const KPIS_FIN_VAZIO: KpisFin = {
  faturamento_total: 0,
  faturamento_mensal: 0,
  faturamento_hora: 0,
  receita_perdida: 0,
  receita_por_hora_reservada: null,
  reservas_sem_valor: 0,
  salas_sem_valor: 0,
}

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`

export function KpisFinanceiro({ k }: { k: KpisFin }) {
  const porHora = k.receita_por_hora_reservada == null ? null : Number(k.receita_por_hora_reservada)
  const semValor = [
    k.reservas_sem_valor > 0 && plural(k.reservas_sem_valor, 'reserva', 'reservas'),
    k.salas_sem_valor > 0 && plural(k.salas_sem_valor, 'sala', 'salas'),
  ].filter(Boolean)
  return (
    <div className="grid gap-3">
      {semValor.length > 0 && (
        <p role="status" className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          ⚠ {semValor.join(' e ')} sem valor cadastrado no período. Cadastre os valores em Administração › Salas.
        </p>
      )}
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Tile label="Faturamento previsto" valor={formatMoeda(Number(k.faturamento_total))} detalhe="aluguéis + locações por hora" />
        <Tile label="Aluguéis mensais" valor={formatMoeda(Number(k.faturamento_mensal))} detalhe="proporcional aos dias do período" />
        <Tile
          label="Locações por hora"
          valor={formatMoeda(Number(k.faturamento_hora))}
          detalhe={porHora == null ? undefined : `${formatMoeda(porHora)} por hora reservada`}
        />
        <Tile label="Receita perdida" valor={formatMoeda(Number(k.receita_perdida))} detalhe="reservas canceladas" />
      </div>
    </div>
  )
}
