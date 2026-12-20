import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { canAccess, type Role } from '@/lib/auth/access'
import { demoCredentials, isDemoMode } from '@/lib/demo'

/** Renova a sessão do Supabase e aplica as regras de acesso por perfil. */
export async function updateSession(request: NextRequest): Promise<NextResponse> {
  let response = NextResponse.next({ request })

  const supabase = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (toSet, headers) => {
        toSet.forEach(({ name, value }) => request.cookies.set(name, value))
        response = NextResponse.next({ request })
        toSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options))
        Object.entries(headers ?? {}).forEach(([k, v]) => response.headers.set(k, v))
      },
    },
  })

  const { pathname } = request.nextUrl
  const { data } = await supabase.auth.getClaims()
  let userId = data?.claims?.sub ?? null

  // Modo demonstração: entra automaticamente como o administrador de teste.
  if (!userId && isDemoMode() && !pathname.startsWith('/auth') && !pathname.startsWith('/demo')) {
    const { data: login } = await supabase.auth.signInWithPassword(demoCredentials('admin'))
    userId = login.user?.id ?? null
  }

  let role: Role | null = null
  if (userId) {
    const { data: profile } = await supabase.from('profiles').select('role, ativo').eq('id', userId).maybeSingle()
    if (profile?.ativo) role = profile.role as Role
  }

  const decision = canAccess(pathname, role)

  const redirectTo = (path: string) => {
    const url = request.nextUrl.clone()
    url.pathname = path
    url.search = ''
    const res = NextResponse.redirect(url)
    response.cookies.getAll().forEach((c) => res.cookies.set(c))
    return res
  }

  if (decision === 'login') {
    if (userId && !role) await supabase.auth.signOut() // perfil inativo
    return redirectTo('/login')
  }
  if (decision === 'forbidden') return redirectTo('/agenda')
  if (role && (pathname === '/login' || pathname === '/')) return redirectTo('/agenda')

  return response
}
