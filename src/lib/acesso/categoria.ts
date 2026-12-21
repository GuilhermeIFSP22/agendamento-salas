import type { Sala } from '@/lib/types/domain'

export type CategoriaSala = Sala['categoria']
export type CategoriaCliente = CategoriaSala | 'misto' | null

export const ROTULO_CATEGORIA: Record<CategoriaSala | 'misto', string> = {
  locatario: 'Locatário',
  sublocatario: 'Sublocatário',
  misto: 'Misto',
}

/** Categoria do profissional, calculada pelas salas liberadas para ele. */
export function categoriaDoCliente(salaIds: string[], salas: Pick<Sala, 'id' | 'categoria'>[]): CategoriaCliente {
  const cats = new Set(salas.filter((s) => salaIds.includes(s.id)).map((s) => s.categoria))
  if (cats.size === 0) return null
  if (cats.size > 1) return 'misto'
  return [...cats][0]
}

export function agruparPorCategoria<T extends Pick<Sala, 'categoria'>>(salas: T[]): { locatario: T[]; sublocatario: T[] } {
  return {
    locatario: salas.filter((s) => s.categoria === 'locatario'),
    sublocatario: salas.filter((s) => s.categoria === 'sublocatario'),
  }
}
