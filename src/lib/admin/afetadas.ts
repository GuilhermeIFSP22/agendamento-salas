/** Ids das reservas futuras que bloquearam uma mudança administrativa (DETAIL do erro), ou null se for outro erro. */
export function parseReservasAfetadas(err: { message?: string; details?: string } | null | undefined): string[] | null {
  if (!err || err.message?.trim() !== 'RESERVAS_FUTURAS_AFETADAS') return null
  try {
    const ids = JSON.parse(err.details ?? '[]')
    return Array.isArray(ids) ? ids.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}
