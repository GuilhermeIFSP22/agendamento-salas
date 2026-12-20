import type { Role } from '@/lib/auth/access'

/** Usuários de teste criados por supabase/seed.sql. */
const DEMO_EMAILS: Record<Role, string> = {
  admin: 'admin@teste.local',
  basic: 'basico@teste.local',
}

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

export function outroPerfil(role: Role): Role {
  return role === 'admin' ? 'basic' : 'admin'
}
