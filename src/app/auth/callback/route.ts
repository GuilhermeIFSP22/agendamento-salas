import { NextResponse, type NextRequest } from 'next/server'
import type { EmailOtpType } from '@supabase/supabase-js'
import { createServerClient } from '@/lib/supabase/server'

/** Recebe links de e-mail do Supabase (convite, recuperação de senha) e cria a sessão. */
export async function GET(request: NextRequest) {
  const url = request.nextUrl
  const next = url.searchParams.get('next')
  const destino = next && next.startsWith('/') && !next.startsWith('//') ? next : '/agenda'
  const supabase = await createServerClient()

  const code = url.searchParams.get('code')
  const tokenHash = url.searchParams.get('token_hash')
  const type = url.searchParams.get('type') as EmailOtpType | null

  const { error } = code
    ? await supabase.auth.exchangeCodeForSession(code)
    : tokenHash && type
      ? await supabase.auth.verifyOtp({ token_hash: tokenHash, type })
      : { error: new Error('link inválido') }

  return NextResponse.redirect(new URL(error ? '/login' : destino, url.origin))
}
