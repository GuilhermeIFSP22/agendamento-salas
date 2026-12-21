import { createHash } from 'node:crypto'
import { z } from 'zod'

export const MENSAGEM_PEDIDO_ENVIADO = 'Pedido enviado. Você vai receber um e-mail quando o acesso for aprovado.'

export const solicitacaoSchema = z.object({
  nome: z.string().trim().min(1, 'Informe o nome.').max(120),
  email: z.string().trim().toLowerCase().pipe(z.email('E-mail inválido.')),
  telefone: z.string().trim().min(8, 'Informe um telefone válido.').max(40),
})

/** Hash do IP para limitar pedidos sem guardar o IP em si. */
export function hashIp(ip: string, segredo: string): string {
  return createHash('sha256').update(`${segredo}:${ip}`).digest('hex')
}

export function ipDaRequisicao(h: Headers): string {
  return h.get('x-forwarded-for')?.split(',')[0]?.trim() || 'desconhecido'
}
