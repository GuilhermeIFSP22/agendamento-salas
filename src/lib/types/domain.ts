import type { Role } from '@/lib/auth/access'

export type { Role }

export type Profile = {
  id: string
  nome: string
  email: string | null
  role: Role
  ativo: boolean
  /** Cliente ligado ao login (profissionais). */
  cliente_id: string | null
}

export type Sala = {
  id: string
  nome: string
  capacidade: number | null
  descricao: string | null
  cor: string
  categoria: 'locatario' | 'sublocatario'
  ativa: boolean
  ativa_desde: string
  desativada_em: string | null
}

export type Cliente = {
  id: string
  nome: string
  documento: string | null
  email: string | null
  telefone: string | null
}

export type ReservaStatus = 'confirmada' | 'cancelada'

export type Reserva = {
  id: string
  sala_id: string
  cliente_id: string | null
  titulo: string
  observacoes: string | null
  inicio: string
  fim: string
  status: ReservaStatus
  criado_por: string
  cancelado_em: string | null
  cancelado_por: string | null
  created_at: string
  updated_at: string
  serie_id?: string | null
  /** Nome do paciente (texto livre, digitado por quem reserva). */
  paciente?: string | null
  serie_ordem?: number | null
}

export type Frequencia = 'diaria' | 'semanal' | 'quinzenal' | 'mensal' | 'anual' | 'personalizada'

export type Unidade = 'dia' | 'semana' | 'mes'

export type Serie = {
  id: string
  sala_id: string
  cliente_id: string | null
  titulo: string
  observacoes: string | null
  frequencia: Frequencia
  data_inicio: string
  data_fim: string
  hora_inicio: string
  hora_fim: string
  criado_por: string
  created_at: string
}

export type StatusPedido = 'pendente' | 'aceito' | 'recusado' | 'desistido'

/** Pedido de cancelamento com menos de 24h (tabela cancelamentos_solicitados). */
export type PedidoCancelamento = {
  id: string
  reserva_id: string
  cliente_id: string
  solicitado_por: string
  motivo: string | null
  status: StatusPedido
  decidido_por: string | null
  decidido_por_perfil: Role | null
  decidido_em: string | null
  motivo_recusa: string | null
  visto_pelo_solicitante: boolean
  created_at: string
}

/** Horários por dia da semana: chaves "0".."6" (0 = domingo); null = fechado. */
export type Horarios = Partial<Record<'0' | '1' | '2' | '3' | '4' | '5' | '6', [string, string] | null>>

export type HorarioVersao = { id: string; vigente_desde: string; horarios: Horarios }

export type Fechamento = { id: string; data: string; motivo: string }

export type HistoricoEntrada = {
  id: number
  reserva_id: string
  acao: 'criada' | 'alterada' | 'cancelada'
  dados_antes: Partial<Reserva> | null
  dados_depois: Partial<Reserva> | null
  alterado_por: string | null
  alterado_em: string
}

export type ActionResult<T> = { ok: true; data: T } | { ok: false; error: string }
