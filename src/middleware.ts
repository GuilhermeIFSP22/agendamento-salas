import type { NextRequest } from 'next/server'
import { updateSession } from '@/lib/supabase/proxy'

// Convenção `middleware` (runtime Edge) em vez de `proxy` (Node.js): o empacotador de
// Edge Functions do Netlify falha ao converter o proxy Node.js quando o build roda no Windows.
export async function middleware(request: NextRequest) {
  return updateSession(request)
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)'],
}
