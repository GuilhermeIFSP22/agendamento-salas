import { fromZonedTime } from 'date-fns-tz'
import { TZ } from './calendar'

/** Intervalo ocupado no dia, em minutos desde 00:00 (hora de São Paulo), [inicio, fim). */
export type Ocupado = { inicio: number; fim: number }

export type DisponibilidadeInput = {
  /** Faixa de funcionamento do dia ["HH:MM","HH:MM"] ou null se fechado. */
  faixa: [string, string] | null
  granularidade: number
  ocupados: Ocupado[]
  /** Minuto mínimo para o fim de uma reserva (ex.: "agora" para usuário básico). */
  minimo?: number
}

export const paraMinutos = (hhmm: string): number => {
  const [h, m] = hhmm.split(':').map(Number)
  return h * 60 + m
}

export const paraHora = (min: number): string =>
  `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`

const sobrepoe = (ini: number, fim: number, ocupados: Ocupado[]) => ocupados.some((o) => ini < o.fim && fim > o.inicio)

/** Horários de início livres: dentro do funcionamento, sem conflito e (se houver) após o mínimo. */
export function opcoesInicio({ faixa, granularidade, ocupados, minimo }: DisponibilidadeInput): string[] {
  if (!faixa) return []
  const abre = paraMinutos(faixa[0])
  const fecha = paraMinutos(faixa[1])
  const out: string[] = []
  for (let t = abre; t + granularidade <= fecha; t += granularidade) {
    if (minimo != null && t + granularidade <= minimo) continue
    if (!sobrepoe(t, t + granularidade, ocupados)) out.push(paraHora(t))
  }
  return out
}

/** Horários de fim para um início: até a próxima reserva ou o fechamento. */
export function opcoesFim(inicio: string, input: DisponibilidadeInput): string[] {
  if (!inicio || !opcoesInicio(input).includes(inicio)) return []
  const ini = paraMinutos(inicio)
  const fecha = paraMinutos(input.faixa![1])
  const proxima = Math.min(fecha, ...input.ocupados.filter((o) => o.inicio >= ini + input.granularidade).map((o) => o.inicio))
  const out: string[] = []
  for (let t = ini + input.granularidade; t <= proxima; t += input.granularidade) out.push(paraHora(t))
  return out
}

type ReservaMin = { id: string; inicio: string; fim: string; status: string }

/** Intervalos ocupados num dia (yyyy-MM-dd, hora de SP), ignorando canceladas e a reserva `excluirId`. */
export function ocupadosDoDia(reservas: ReservaMin[], dia: string, excluirId?: string): Ocupado[] {
  const inicioDia = fromZonedTime(`${dia}T00:00:00`, TZ).getTime()
  const fimDia = inicioDia + 24 * 60 * 60_000
  return reservas
    .filter((r) => r.status === 'confirmada' && r.id !== excluirId)
    .map((r) => ({ ini: Date.parse(r.inicio), fim: Date.parse(r.fim) }))
    .filter((r) => r.ini < fimDia && r.fim > inicioDia)
    .map((r) => ({
      inicio: Math.max(0, Math.round((r.ini - inicioDia) / 60_000)),
      fim: Math.min(24 * 60, Math.round((r.fim - inicioDia) / 60_000)),
    }))
    .sort((a, b) => a.inicio - b.inicio)
}
