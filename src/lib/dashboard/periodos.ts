import { differenceInCalendarDays, endOfMonth, endOfWeek, format, isValid, parseISO, startOfMonth, startOfWeek, subDays } from 'date-fns'

export type Preset = 'semana' | 'mes' | '30d' | '90d' | 'custom'
export const PRESETS: { value: Preset; label: string }[] = [
  { value: 'semana', label: 'Esta semana' },
  { value: 'mes', label: 'Este mês' },
  { value: '30d', label: 'Últimos 30 dias' },
  { value: '90d', label: 'Últimos 90 dias' },
  { value: 'custom', label: 'Personalizado' },
]

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const ymd = (d: Date) => format(d, 'yyyy-MM-dd')
const valida = (s?: string) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && isValid(parseISO(s))

/** Período [de, ate] (inclusivo, yyyy-MM-dd) para um atalho. `hoje` deve ser a data em São Paulo. */
export function resolvePeriodo(preset: Preset, hoje: Date, custom?: { de?: string; ate?: string }): { de: string; ate: string } {
  switch (preset) {
    case 'semana':
      return { de: ymd(startOfWeek(hoje, { weekStartsOn: 1 })), ate: ymd(endOfWeek(hoje, { weekStartsOn: 1 })) }
    case '30d':
      return { de: ymd(subDays(hoje, 29)), ate: ymd(hoje) }
    case '90d':
      return { de: ymd(subDays(hoje, 89)), ate: ymd(hoje) }
    case 'custom':
      if (valida(custom?.de) && valida(custom?.ate)) {
        const [a, b] = [custom!.de!, custom!.ate!].sort()
        return { de: a, ate: b }
      }
      return resolvePeriodo('mes', hoje)
    case 'mes':
    default:
      return { de: ymd(startOfMonth(hoje)), ate: ymd(endOfMonth(hoje)) }
  }
}

export function granularidadeEvolucao(de: string, ate: string): 'semana' | 'mes' {
  return differenceInCalendarDays(parseISO(ate), parseISO(de)) > 120 ? 'mes' : 'semana'
}

export function formatPercent(x: number): string {
  return `${(x * 100).toFixed(1).replace('.', ',')}%`
}

const moeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })

/** 'R$ 1.234,56'; '—' para nulo. */
export function formatMoeda(v: number | null | undefined): string {
  return v == null ? '—' : moeda.format(v)
}

export function formatDuracao(min: number | null | undefined): string {
  if (min == null) return '—'
  const total = Math.round(min)
  const h = Math.floor(total / 60)
  const m = total % 60
  if (h === 0) return `${m}min`
  return m === 0 ? `${h}h` : `${h}h ${m}min`
}

export type Filtros = { preset: Preset; de: string; ate: string; salas: string[] | null }

/** Lê os filtros do dashboard da query string. */
export function parseFiltros(sp: Record<string, string | string[] | undefined>, hoje: Date): Filtros {
  const get = (k: string) => (Array.isArray(sp[k]) ? sp[k]![0] : (sp[k] as string | undefined))
  const raw = get('preset')
  const preset: Preset = PRESETS.some((p) => p.value === raw) ? (raw as Preset) : '30d'
  const { de, ate } = resolvePeriodo(preset, hoje, { de: get('de'), ate: get('ate') })
  const salasRaw = get('salas')
  const salas = salasRaw ? salasRaw.split(',').filter((x) => UUID.test(x)) : null
  return { preset, de, ate, salas: salas && salas.length ? salas : null }
}
