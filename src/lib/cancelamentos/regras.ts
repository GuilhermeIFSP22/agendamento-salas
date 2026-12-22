import type { PedidoCancelamento, Reserva, Role, StatusPedido } from '@/lib/types/domain'

/** Colunas de cancelamentos_solicitados lidas pelo front. */
export const PEDIDO_CAMPOS =
  'id, reserva_id, cliente_id, solicitado_por, motivo, status, decidido_por, decidido_por_perfil, decidido_em, motivo_recusa, visto_pelo_solicitante, created_at'

export type StatusEfetivo = StatusPedido | 'expirado'

export type PedidoComReserva = PedidoCancelamento & {
  reserva: Pick<Reserva, 'inicio' | 'fim' | 'sala_id' | 'titulo'>
}

const DIA_MS = 24 * 3600_000

/** O profissional precisa de aceite para cancelar: falta menos de 24h para começar (ou já começou) e ainda não terminou. */
export function precisaAceite(inicioIso: string, fimIso: string, now: Date): boolean {
  const agora = now.getTime()
  return new Date(fimIso).getTime() >= agora && new Date(inicioIso).getTime() - agora < DIA_MS
}

/** Pendente cuja reserva já começou é exibido como expirado. */
export function statusEfetivo(status: StatusPedido, inicioIso: string, now: Date): StatusEfetivo {
  return status === 'pendente' && new Date(inicioIso).getTime() <= now.getTime() ? 'expirado' : status
}

export const ROTULO_STATUS: Record<StatusEfetivo, string> = {
  pendente: 'Pendente',
  aceito: 'Aceito',
  recusado: 'Recusado',
  desistido: 'Desistiu',
  expirado: 'Expirado',
}

const efetivo = (p: PedidoComReserva, now: Date) => statusEfetivo(p.status, p.reserva.inicio, now)

/** Pendentes primeiro (o que começa antes vem antes); depois os mais recentes. */
export function ordenarPedidos<T extends PedidoComReserva>(pedidos: T[], now: Date): T[] {
  return [...pedidos].sort((a, b) => {
    const pa = efetivo(a, now) === 'pendente'
    const pb = efetivo(b, now) === 'pendente'
    if (pa !== pb) return pa ? -1 : 1
    if (pa) return a.reserva.inicio.localeCompare(b.reserva.inicio)
    return b.created_at.localeCompare(a.created_at)
  })
}

/** Pedidos aguardando decisão (não expirados). */
export function contarPendentes(pedidos: PedidoComReserva[], now: Date): number {
  return pedidos.filter((p) => efetivo(p, now) === 'pendente').length
}

/** Decididos ou expirados que o profissional ainda não viu. */
export function contarNaoVistos(pedidos: PedidoComReserva[], now: Date): number {
  return pedidos.filter((p) => !p.visto_pelo_solicitante && efetivo(p, now) !== 'pendente').length
}

/** Aplica um pedido (de uma ação ou do Realtime) à lista de pendentes da agenda. */
export function mesclarPedido(lista: PedidoCancelamento[], p: PedidoCancelamento): PedidoCancelamento[] {
  const sem = lista.filter((x) => x.id !== p.id)
  return p.status === 'pendente' ? [...sem, p] : sem
}

export type AcoesPainel = {
  decidir: boolean
  desistir: boolean
  solicitar: boolean
  cancelarDireto: boolean
  editar: boolean
  avisoEmAndamento: boolean
}

/** Quais ações o painel da reserva mostra para cada perfil e situação. */
export function acoesDoPainel(s: {
  role: Role
  editavel: boolean
  temPedido: boolean
  /** Profissional dentro das 24h (precisaAceite). */
  aceite: boolean
  emAndamento: boolean
}): AcoesPainel {
  const profissional = s.role === 'profissional'
  const decidir = s.temPedido && !profissional && !s.emAndamento
  if (profissional) {
    const livre = s.editavel && !s.temPedido
    return {
      decidir: false,
      desistir: s.editavel && s.temPedido,
      solicitar: livre && s.aceite && !s.emAndamento,
      cancelarDireto: livre && !s.aceite,
      editar: livre,
      avisoEmAndamento: livre && s.aceite && s.emAndamento,
    }
  }
  return {
    decidir,
    desistir: false,
    solicitar: false,
    cancelarDireto: s.editavel && !decidir,
    editar: s.editavel,
    avisoEmAndamento: false,
  }
}

export const MOTIVO_MAX = 500

/** Valida a decisão sobre um pedido: recusar exige motivo (até 500 caracteres); aceitar não. */
export function validarDecisao(
  aceitar: boolean,
  motivo: string | null,
): { ok: true; motivo: string | null } | { ok: false; error: string } {
  const texto = motivo?.trim() ?? ''
  if (texto.length > MOTIVO_MAX) return { ok: false, error: `O motivo pode ter até ${MOTIVO_MAX} caracteres.` }
  if (aceitar) return { ok: true, motivo: texto || null }
  if (!texto) return { ok: false, error: 'Informe o motivo da recusa.' }
  return { ok: true, motivo: texto }
}
