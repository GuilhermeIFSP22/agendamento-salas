import { NextResponse, type NextRequest } from 'next/server'
import type { EmailOtpType } from '@supabase/supabase-js'
import { createServerClient } from '@/lib/supabase/server'
import { destinoSeguro } from '@/lib/auth/hash'

/** Recebe links de e-mail do Supabase (convite, recuperação de senha) e cria a sessão. */
export async function GET(request: NextRequest) {
  const url = request.nextUrl
  const destino = destinoSeguro(url.searchParams.get('next'))
  const code = url.searchParams.get('code')
  const tokenHash = url.searchParams.get('token_hash')
  const type = url.searchParams.get('type') as EmailOtpType | null

  if (!code && !tokenHash) {
    // Fluxo implícito (ex.: convite enviado pelo admin): a sessão vem no fragmento #...,
    // que só o navegador enxerga. O redirect preserva o fragmento.
    const confirmar = new URL('/auth/confirmar', url.origin)
    confirmar.searchParams.set('next', destino)
    return NextResponse.redirect(confirmar)
  }

  const supabase = await createServerClient()
  const { error } = code
    ? await supabase.auth.exchangeCodeForSession(code)
    : await supabase.auth.verifyOtp({ token_hash: tokenHash!, type: type ?? 'email' })

  return NextResponse.redirect(new URL(error ? '/login?erro=link' : destino, url.origin))
}
