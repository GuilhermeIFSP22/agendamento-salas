export type Role = 'admin' | 'basic'
export type AccessDecision = 'ok' | 'login' | 'forbidden'

const PUBLIC_ROUTES = ['/login', '/recuperar-senha', '/nova-senha', '/auth/callback', '/auth/confirmar']
const ADMIN_ROUTES = ['/dashboard', '/admin']

const matches = (pathname: string, base: string) => pathname === base || pathname.startsWith(`${base}/`)

/** Decide se um usuário (ou visitante, role null) pode acessar uma rota. */
export function canAccess(pathname: string, role: Role | null): AccessDecision {
  if (PUBLIC_ROUTES.some((r) => matches(pathname, r))) return 'ok'
  if (!role) return 'login'
  if (ADMIN_ROUTES.some((r) => matches(pathname, r)) && role !== 'admin') return 'forbidden'
  return 'ok'
}
