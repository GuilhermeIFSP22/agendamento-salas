'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { comAdmin, type AdminResult } from '@/lib/admin/guard'
import { createAdminClient } from '@/lib/supabase/admin'
import { mapDbError } from '@/lib/reservas/errors'
import { isDemoMode } from '@/lib/demo'

const conviteSchema = z.object({
  email: z.email('E-mail inválido.'),
  nome: z.string().trim().min(1, 'Informe o nome.').max(120),
  role: z.enum(['admin', 'secretaria']),
})

/** Perfis geridos na aba Usuários (profissionais ficam na aba Clientes). */
export type PerfilEquipe = 'admin' | 'secretaria'

export async function convidarUsuario(input: z.input<typeof conviteSchema>): Promise<AdminResult> {
  return comAdmin(async ({ supabase }) => {
    if (isDemoMode()) return { ok: false, error: 'Convites estão desativados no modo demonstração.' }
    const p = conviteSchema.safeParse(input)
    if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? 'Dados inválidos.' }
    const site = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000'
    const admin = createAdminClient()
    const { data, error } = await admin.auth.admin.inviteUserByEmail(p.data.email, {
      data: { nome: p.data.nome },
      redirectTo: `${site}/auth/callback?next=/nova-senha`,
    })
    if (error || !data.user) {
      return { ok: false, error: error?.message?.includes('already') ? 'Já existe um usuário com este e-mail.' : 'Não foi possível enviar o convite.' }
    }
    {
      const { error: e2 } = await supabase.from('profiles').update({ role: p.data.role }).eq('id', data.user.id)
      if (e2) return { ok: false, error: mapDbError(e2) }
    }
    revalidatePath('/admin/usuarios')
    return { ok: true, data: null }
  })
}

export async function alterarPerfil(id: string, role: PerfilEquipe): Promise<AdminResult> {
  return comAdmin(async ({ supabase, profile }) => {
    if (id === profile.id) return { ok: false, error: 'Você não pode alterar o seu próprio perfil.' }
    if (!['admin', 'secretaria'].includes(role)) return { ok: false, error: 'Perfil inválido.' }
    const { error } = await supabase.from('profiles').update({ role }).eq('id', id)
    if (error) return { ok: false, error: mapDbError(error) }
    revalidatePath('/admin/usuarios')
    return { ok: true, data: null }
  })
}

export async function alterarAtivo(id: string, ativo: boolean): Promise<AdminResult> {
  return comAdmin(async ({ supabase, profile }) => {
    if (id === profile.id) return { ok: false, error: 'Você não pode desativar a si mesmo.' }
    const { error } = await supabase.from('profiles').update({ ativo }).eq('id', id)
    if (error) return { ok: false, error: mapDbError(error) }
    revalidatePath('/admin/usuarios')
    return { ok: true, data: null }
  })
}
