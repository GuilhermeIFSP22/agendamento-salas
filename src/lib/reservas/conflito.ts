/** Bloco da agenda (reserva ou "Ocupado") com o mínimo para checar sobreposição. */
export type BlocoAgenda = { id: string; resourceId: string; start: Date; end: Date }

/**
 * Há outra reserva na sala que se sobrepõe a [inicio, fim)? Encostar (uma termina quando a outra
 * começa) é permitido, como no banco. `ignorarId` é a própria reserva ao mover/redimensionar.
 */
export function temConflito(eventos: BlocoAgenda[], salaId: string, inicio: Date, fim: Date, ignorarId?: string): boolean {
  return eventos.some(
    (e) => e.resourceId === salaId && e.id !== ignorarId && inicio.getTime() < e.end.getTime() && fim.getTime() > e.start.getTime(),
  )
}

/** Primeira sala de `salas` (na ordem dada) livre em [inicio, fim), ou null se todas estiverem ocupadas. */
export function primeiraSalaLivre(eventos: BlocoAgenda[], salas: string[], inicio: Date, fim: Date): string | null {
  return salas.find((s) => !temConflito(eventos, s, inicio, fim)) ?? null
}
