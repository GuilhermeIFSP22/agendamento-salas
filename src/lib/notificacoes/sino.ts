import { format } from 'date-fns'
import { statusEfetivo, type PedidoComReserva } from '@/lib/cancelamentos/regras'
import { toSaoPauloDate } from '@/lib/reservas/calendar'
import type { Role } from '@/lib/types/domain'

/** Pedido de cancelamento como o sino lê: com sala e cliente para o resumo. */
export type PedidoDoSino = PedidoComReserva & {
  reserva: PedidoComReserva['reserva'] & { sala?: { nome: string } | null }
  cliente?: { nome: string } | null
}

/** Pedido de acesso ao sistema (só o admin vê). */
export type SolicitacaoDoSino = { id: string; nome: string; created_at: string }

export type ItemDoSino = { chave: string; tipo: string; resumo: string; href: string }

const quando = (iso: string) => format(toSaoPauloDate(iso), 'dd/MM HH:mm')

const DECISAO: Record<string, string> = { aceito: 'foi aceito', recusado: 'foi recusado', expirado: 'expirou sem decisão' }

/**
 * O que aparece ao abrir o sino.
 * Admin e secretária: o que aguarda a decisão deles (cancelamentos e, só para o admin, pedidos de acesso).
 * Profissional: decisões sobre os pedidos dele que ainda não viu.
 */
export function itensDoSino(role: Role, pedidos: PedidoDoSino[], solicitacoes: SolicitacaoDoSino[], agora: Date): ItemDoSino[] {
  if (role === 'profissional') {
    return pedidos
      .filter((p) => !p.visto_pelo_solicitante)
      .flatMap((p) => {
        const decisao = DECISAO[statusEfetivo(p.status, p.reserva.inicio, agora)]
        if (!decisao) return []
        return [{
          chave: `decisao-${p.id}`,
          tipo: 'Cancelamento',
          resumo: `Cancelamento de “${p.reserva.titulo}” (${quando(p.reserva.inicio)}) ${decisao}`,
          href: '/cancelamentos',
        }]
      })
  }

  const cancelamentos = pedidos
    .filter((p) => statusEfetivo(p.status, p.reserva.inicio, agora) === 'pendente')
    .sort((a, b) => a.reserva.inicio.localeCompare(b.reserva.inicio))
    .map((p) => ({
      chave: `cancelamento-${p.id}`,
      tipo: 'Cancelamento',
      resumo: [`${p.cliente?.nome ?? 'O profissional'} quer cancelar “${p.reserva.titulo}”`, p.reserva.sala?.nome, quando(p.reserva.inicio)]
        .filter(Boolean)
        .join(' · '),
      href: '/cancelamentos',
    }))

  const acessos =
    role === 'admin'
      ? solicitacoes.map((s) => ({
          chave: `acesso-${s.id}`,
          tipo: 'Pedido de acesso',
          resumo: `${s.nome} pediu acesso ao sistema · ${quando(s.created_at)}`,
          href: '/admin/clientes',
        }))
      : []

  return [...cancelamentos, ...acessos]
}
