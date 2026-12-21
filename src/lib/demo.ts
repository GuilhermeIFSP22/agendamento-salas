import type { Role } from '@/lib/auth/access'

/** Usuários de teste criados por supabase/seed.sql. */
const DEMO_EMAILS: Record<Role, string> = {
  admin: 'admin@teste.local',
  secretaria: 'secretaria@teste.local',
  profissional: 'profissional@teste.local',
}

const PERFIS: Role[] = ['admin', 'secretaria', 'profissional']

/**
 * Modo demonstração (somente ambientes de teste): visitantes entram automaticamente
 * como o administrador de teste, sem tela de login. Ative com DEMO_MODE=true.
 */
export function isDemoMode(): boolean {
  // NEXT_PUBLIC_* é embutida no build (necessário no middleware Edge do Netlify).
  return process.env.NEXT_PUBLIC_DEMO_MODE === 'true' || process.env.DEMO_MODE === 'true'
}

export function demoCredentials(role: Role): { email: string; password: string } {
  return { email: DEMO_EMAILS[role], password: process.env.DEMO_PASSWORD ?? 'senha123' }
}

/** Os outros perfis de teste, para os links "Ver como …" do banner de demonstração. */
export function outrosPerfis(role: Role): Role[] {
  return PERFIS.filter((p) => p !== role)
}

export function perfilDemo(valor: string | null): Role {
  return PERFIS.includes(valor as Role) ? (valor as Role) : 'admin'
}
