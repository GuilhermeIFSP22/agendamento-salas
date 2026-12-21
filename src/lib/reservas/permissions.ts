import type { Role } from '@/lib/auth/access'

type ReservaPerm = { criado_por: string; cliente_id: string | null; fim: string; status: string }
type UserPerm = { id: string; role: Role; cliente_id: string | null }

/**
 * Espelha as regras do banco (RLS + trigger) para habilitar/desabilitar ações na interface.
 * A visibilidade por sala (secretária: Sublocatário; profissional: salas liberadas) já vem
 * filtrada do banco, então aqui só entram dono e passado.
 */
export function canEditReserva(r: ReservaPerm, user: UserPerm, now: Date): boolean {
  if (r.status !== 'confirmada') return false
  if (user.role === 'admin') return true
  if (new Date(r.fim) < now) return false
  if (user.role === 'secretaria') return true
  // Profissional: só reservas em nome do próprio cliente (igual a eh_minha_reserva no banco).
  return r.cliente_id !== null && r.cliente_id === user.cliente_id
}

/** Instantes reais (UTC). Só o admin cria reservas que já terminaram. */
export function canCreateAt(_inicio: Date, fim: Date, role: Role, now: Date): boolean {
  return role === 'admin' || fim >= now
}
