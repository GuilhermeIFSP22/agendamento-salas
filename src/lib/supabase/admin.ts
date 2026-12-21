import 'server-only'
import { createClient } from '@supabase/supabase-js'

/**
 * Cliente com service role: ignora RLS. Use só em Server Actions já protegidas por checagem de admin,
 * ou para chamar RPCs restritas ao service_role (ex.: registrar_solicitacao no pedido público).
 */
export function createAdminClient() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
}
