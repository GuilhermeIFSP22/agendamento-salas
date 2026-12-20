import { format } from 'date-fns'

/** Agrupa eventos (hora da grade) por dia, em ordem cronológica. */
export function agruparPorDia<E extends { start: Date; end: Date }>(eventos: E[]): { dia: string; data: Date; eventos: E[] }[] {
  const mapa = new Map<string, E[]>()
  for (const e of [...eventos].sort((a, b) => a.start.getTime() - b.start.getTime())) {
    const dia = format(e.start, 'yyyy-MM-dd')
    mapa.set(dia, [...(mapa.get(dia) ?? []), e])
  }
  return [...mapa.entries()]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([dia, evs]) => ({ dia, data: evs[0].start, eventos: evs }))
}
