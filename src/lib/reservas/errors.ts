type DbError = { code?: string; message?: string; details?: string } | null | undefined

const GENERICA = 'Não foi possível salvar. Tente novamente.'

const POR_MENSAGEM: Record<string, string> = {
  FORA_DO_HORARIO: 'Fora do horário de funcionamento.',
  DIA_FECHADO: 'A unidade está fechada nesse dia.',
  SALA_INATIVA: 'Esta sala está inativa.',
  PASSADO_SOMENTE_ADMIN: 'Apenas administradores podem alterar reservas no passado.',
  SOMENTE_ADMIN: 'Apenas administradores podem fazer isso.',
  RESERVAS_FUTURAS_AFETADAS: 'Existem reservas futuras afetadas por esta mudança.',
  HORARIO_INVALIDO: 'Horário inválido: a abertura deve ser antes do fechamento.',
  VIGENCIA_NO_PASSADO: 'A vigência não pode começar no passado.',
  SALAS_OBRIGATORIAS: 'Selecione ao menos uma sala.',
  SOLICITACAO_NAO_ENCONTRADA: 'Este pedido não existe mais.',
  VALOR_EM_VIGOR: 'Um valor que já está valendo não pode ser excluído. Cadastre um novo valor a partir de hoje.',
  VALOR_PASSADO: 'Um novo valor deve começar hoje ou depois, para não alterar os meses anteriores.',
  CANCELAMENTO_REQUER_ACEITE: 'Faltam menos de 24h: o cancelamento precisa de aprovação. Use "Solicitar cancelamento".',
  CANCELAMENTO_PENDENTE: 'Há um pedido de cancelamento pendente. Desista do pedido antes de remarcar.',
  PEDIDO_JA_EXISTE: 'Já existe um pedido de cancelamento para esta reserva.',
  PEDIDO_ENCERRADO: 'Este pedido já foi resolvido ou a reserva já começou.',
  MOTIVO_RECUSA_OBRIGATORIO: 'Informe o motivo da recusa.',
  CANCELAMENTO_DIRETO: 'Faltam 24h ou mais: você pode cancelar a reserva direto.',
  RESERVA_ENCERRADA: 'A reserva já começou ou foi cancelada.',
  SERIE_SEM_SESSOES: 'Nenhuma sessão pôde ser criada: todas as datas estão indisponíveis.',
  NAO_E_SERIE: 'Esta reserva não faz parte de uma série.',
  SERIE_REGRA_INVALIDA: 'Regra de repetição inválida.',
}

/** Traduz erros do Postgres/Supabase para mensagens em pt-BR para o usuário. */
export function mapDbError(err: DbError): string {
  if (!err) return GENERICA
  if (err.code === '23P01') return 'Já existe uma reserva nessa sala nesse horário.'
  if (err.code === '42501') return 'Você não tem permissão para alterar esta reserva.'
  const msg = err.message?.trim() ?? ''
  return POR_MENSAGEM[msg] ?? GENERICA
}

export const SEM_PERMISSAO = 'Você não tem permissão para alterar esta reserva.'
