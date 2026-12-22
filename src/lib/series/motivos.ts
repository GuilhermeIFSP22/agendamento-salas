export type MotivoSerie =
  | 'ocupado'
  | 'fechado'
  | 'fora_do_horario'
  | 'sala_inativa'
  | 'passado'
  | 'dia_inexistente'
  | 'pedido_pendente'

export const ROTULO_MOTIVO: Record<MotivoSerie, string> = {
  ocupado: 'horário ocupado',
  fechado: 'unidade fechada',
  fora_do_horario: 'fora do horário de funcionamento',
  sala_inativa: 'sala inativa',
  passado: 'data no passado',
  dia_inexistente: 'dia inexistente no mês',
  pedido_pendente: 'há pedido de cancelamento pendente',
}

/** "10 de 12 sessões criadas". */
export function resumoTexto(criadas: number, total: number): string {
  return total === 1 ? `${criadas} de ${total} sessão criada` : `${criadas} de ${total} sessões criadas`
}
