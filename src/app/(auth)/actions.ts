'use server'

import { redirect } from 'next/navigation'
import { createServerClient } from '@/lib/supabase/server'

export type FormState = { error?: string; message?: string }

export async function entrar(_: FormState, formData: FormData): Promise<FormState> {
  const supabase = await createServerClient()
  const { error } = await supabase.auth.signInWithPassword({
    email: String(formData.get('email') ?? ''),
    password: String(formData.get('senha') ?? ''),
  })
  if (error) return { error: 'E-mail ou senha inválidos.' }
  redirect('/agenda')
}

export async function sair() {
  const supabase = await createServerClient()
  await supabase.auth.signOut()
  redirect('/login')
}

export async function recuperarSenha(_: FormState, formData: FormData): Promise<FormState> {
  const supabase = await createServerClient()
  const site = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000'
  await supabase.auth.resetPasswordForEmail(String(formData.get('email') ?? ''), {
    redirectTo: `${site}/auth/callback?next=/nova-senha`,
  })
  // Mesma resposta exista ou não o e-mail (não revela cadastros).
  return { message: 'Se o e-mail estiver cadastrado, você receberá um link para redefinir a senha.' }
}

export async function definirNovaSenha(_: FormState, formData: FormData): Promise<FormState> {
  const senha = String(formData.get('senha') ?? '')
  const confirmacao = String(formData.get('confirmacao') ?? '')
  if (senha.length < 8) return { error: 'A senha deve ter ao menos 8 caracteres.' }
  if (senha !== confirmacao) return { error: 'As senhas não conferem.' }
  const supabase = await createServerClient()
  const { error } = await supabase.auth.updateUser({ password: senha })
  if (error) return { error: 'Não foi possível alterar a senha. O link pode ter expirado.' }
  redirect('/agenda')
}
