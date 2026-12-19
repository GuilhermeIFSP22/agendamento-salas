import 'server-only'
import { createServerClient as createSsrClient } from '@supabase/ssr'
import { cookies } from 'next/headers'

/** Cliente Supabase para Server Components, Server Actions e Route Handlers (sessão do usuário, RLS ativo). */
export async function createServerClient() {
  const cookieStore = await cookies()
  return createSsrClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (toSet) => {
        try {
          toSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options))
        } catch {
          // Chamado de um Server Component: o proxy cuida de renovar a sessão.
        }
      },
    },
  })
}
