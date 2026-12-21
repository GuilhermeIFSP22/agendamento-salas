'use server'

import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { createServerClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { hashIp, ipDaRequisicao, MENSAGEM_PEDIDO_ENVIADO, solicitacaoSchema } from '@/lib/acesso/solicitacao'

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

/**
 * Pedido público de acesso. Responde sempre a mesma mensagem (não revela cadastros);
 * duplicados, e-mails já cadastrados e excesso por IP são ignorados no banco.
 */
export async function solicitarAcesso(_: FormState, formData: FormData): Promise<FormState> {
  if (String(formData.get('site') ?? '') !== '') return { message: MENSAGEM_PEDIDO_ENVIADO } // honeypot
  const p = solicitacaoSchema.safeParse({
    nome: String(formData.get('nome') ?? ''),
    email: String(formData.get('email') ?? ''),
    telefone: String(formData.get('telefone') ?? ''),
  })
  if (!p.success) return { error: p.error.issues[0]?.message ?? 'Dados inválidos.' }
  const ip = ipDaRequisicao(await headers())
  const { error } = await createAdminClient().rpc('registrar_solicitacao', {
    p_nome: p.data.nome,
    p_email: p.data.email,
    p_telefone: p.data.telefone,
    p_ip_hash: hashIp(ip, process.env.SUPABASE_SERVICE_ROLE_KEY ?? ''),
  })
  if (error) return { error: 'Não foi possível enviar o pedido agora. Tente novamente mais tarde.' }
  return { message: MENSAGEM_PEDIDO_ENVIADO }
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
