/**
 * Tópico de canal Realtime exclusivo por assinatura.
 * O supabase-js devolve o canal já existente quando o nome se repete; como a remoção do canal
 * anterior é assíncrona, reusar o nome ao remontar (troca de página, StrictMode) deixava a
 * nova assinatura presa num canal que estava saindo.
 */
export function topicoUnico(base: string): string {
  return `${base}-${crypto.randomUUID()}`
}
