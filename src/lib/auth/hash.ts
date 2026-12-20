export type HashSession =
  | { ok: true; access_token: string; refresh_token: string; type: string | null }
  | { ok: false; error: string }

/** Lê a sessão que o Supabase coloca no fragmento (#...) de links de convite/recuperação. */
export function parseHashSession(hash: string): HashSession {
  const p = new URLSearchParams(hash.replace(/^#/, ''))
  if (p.get('error') || p.get('error_code')) {
    return { ok: false, error: 'Este link é inválido ou expirou. Peça um novo convite ou redefina sua senha.' }
  }
  const access_token = p.get('access_token')
  const refresh_token = p.get('refresh_token')
  if (!access_token || !refresh_token) return { ok: false, error: 'Link inválido.' }
  return { ok: true, access_token, refresh_token, type: p.get('type') }
}

/** Só permite redirecionar para caminhos internos. */
export function destinoSeguro(next: string | null | undefined): string {
  return next && next.startsWith('/') && !next.startsWith('//') ? next : '/agenda'
}
