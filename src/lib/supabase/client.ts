import { createBrowserClient as createSsrBrowserClient } from '@supabase/ssr'

let client: ReturnType<typeof createSsrBrowserClient> | null = null

/** Cliente Supabase no navegador (singleton). */
export function createBrowserClient() {
  client ??= createSsrBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!)
  return client
}
