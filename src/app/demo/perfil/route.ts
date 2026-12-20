import { NextResponse, type NextRequest } from 'next/server'
import { createServerClient } from '@/lib/supabase/server'
import { demoCredentials, isDemoMode } from '@/lib/demo'

/** Modo demonstração: troca o usuário de teste logado (?como=admin|basic). */
export async function GET(request: NextRequest) {
  if (!isDemoMode()) return new NextResponse('Not found', { status: 404 })
  const como = request.nextUrl.searchParams.get('como') === 'basic' ? 'basic' : 'admin'
  const supabase = await createServerClient()
  await supabase.auth.signOut()
  const { error } = await supabase.auth.signInWithPassword(demoCredentials(como))
  return NextResponse.redirect(new URL(error ? '/login' : '/agenda', request.nextUrl.origin))
}
