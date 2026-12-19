import type { Role } from '@/lib/auth/access'

type ReservaPerm = { criado_por: string; fim: string; status: string }
type UserPerm = { id: string; role: Role }

/** Espelha as regras do banco (RLS + trigger) para habilitar/desabilitar ações na interface. */
export function canEditReserva(r: ReservaPerm, user: UserPerm, now: Date): boolean {
  if (r.status !== 'confirmada') return false
  if (user.role === 'admin') return true
  return r.criado_por === user.id && new Date(r.fim) >= now
}

/** Instantes reais (UTC). Básico não cria reservas que já terminaram. */
export function canCreateAt(_inicio: Date, fim: Date, role: Role, now: Date): boolean {
  return role === 'admin' || fim >= now
}
