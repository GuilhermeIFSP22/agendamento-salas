export type MotivoSerie =
  | 'ocupado'
  | 'fechado'
  | 'fora_do_horario'
  | 'sala_inativa'
  | 'passado'
  | 'dia_inexistente'
  | 'pedido_pendente'
  | 'horario_invalido'

export const ROTULO_MOTIVO: Record<MotivoSerie, string> = {
  ocupado: 'horário ocupado',
  fechado: 'unidade fechada',
  fora_do_horario: 'fora do horário de funcionamento',
  sala_inativa: 'sala inativa',
  passado: 'data no passado',
  dia_inexistente: 'dia inexistente no mês',
  pedido_pendente: 'há pedido de cancelamento pendente',
  horario_invalido: 'horário inválido para esta sessão',
}

export type FalhaSerie = { data: string; motivo: MotivoSerie }

export type ResultadoSerie = {
  serieId: string
  criadas: { data: string; reservaId: string }[]
  puladas: FalhaSerie[]
}

/** Retorno de criarSerie: em SERIE_SEM_SESSOES, o erro traz as datas puladas. */
export type CriarSerieResult =
  | { ok: true; data: ResultadoSerie }
  | { ok: false; error: string; puladas?: FalhaSerie[] }

export type ResultadoCancelamentoSerie = { canceladas: number; pedidosCriados: number; falhas: FalhaSerie[] }

export type ResultadoAlteracaoSerie = { alteradas: number; falhas: FalhaSerie[] }

function obj(v: unknown): Record<string, unknown> | null {
  return v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null
}

function ehMotivo(v: unknown): v is MotivoSerie {
  return typeof v === 'string' && Object.prototype.hasOwnProperty.call(ROTULO_MOTIVO, v)
}

/** Lista [{data, motivo}] do banco; ignora itens fora do formato. */
export function parseFalhas(v: unknown): FalhaSerie[] {
  if (!Array.isArray(v)) return []
  return v.flatMap((item) => {
    const o = obj(item)
    if (!o || typeof o.data !== 'string' || !ehMotivo(o.motivo)) return []
    return [{ data: o.data, motivo: o.motivo }]
  })
}

/** Retorno de criar_serie → camelCase; null se o formato não bater. */
export function parseResultadoSerie(json: unknown): ResultadoSerie | null {
  const o = obj(json)
  if (!o || typeof o.serie_id !== 'string' || !Array.isArray(o.criadas)) return null
  const criadas = o.criadas.flatMap((item) => {
    const c = obj(item)
    if (!c || typeof c.data !== 'string' || typeof c.reserva_id !== 'string') return []
    return [{ data: c.data, reservaId: c.reserva_id }]
  })
  return { serieId: o.serie_id, criadas, puladas: parseFalhas(o.puladas) }
}

/** DETAIL do erro SERIE_SEM_SESSOES (JSON das puladas); malformado → []. */
export function parsePuladas(details?: string): FalhaSerie[] {
  if (!details) return []
  try {
    return parseFalhas(JSON.parse(details))
  } catch {
    return []
  }
}

/** Retorno de cancelar_serie_a_partir → camelCase; null se o formato não bater. */
export function parseResultadoCancelamento(json: unknown): ResultadoCancelamentoSerie | null {
  const o = obj(json)
  if (!o || typeof o.canceladas !== 'number' || typeof o.pedidos_criados !== 'number') return null
  return { canceladas: o.canceladas, pedidosCriados: o.pedidos_criados, falhas: parseFalhas(o.falhas) }
}

/** Retorno de alterar_serie_a_partir; null se o formato não bater. */
export function parseResultadoAlteracao(json: unknown): ResultadoAlteracaoSerie | null {
  const o = obj(json)
  if (!o || typeof o.alteradas !== 'number') return null
  return { alteradas: o.alteradas, falhas: parseFalhas(o.falhas) }
}

/** "10 de 12 sessões criadas". */
export function resumoTexto(criadas: number, total: number): string {
  return total === 1 ? `${criadas} de ${total} sessão criada` : `${criadas} de ${total} sessões criadas`
}

/** Mudança em "esta e as próximas": campo ausente (undefined) = manter o valor de cada sessão; null = limpar. */
export type MudancaSerie = {
  sala_id?: string
  titulo?: string
  observacoes?: string | null
  cliente_id?: string | null
  paciente?: string | null
  deslocInicioMin: number
  deslocFimMin: number
}

/** Parâmetros da RPC alterar_serie_a_partir a partir de uma MudancaSerie. */
export function paramsAlteracao(reservaId: string, m: MudancaSerie) {
  return {
    p_reserva: reservaId,
    p_sala: m.sala_id ?? null,
    p_titulo: m.titulo ?? null,
    p_observacoes: m.observacoes ?? null,
    p_cliente: m.cliente_id ?? null,
    p_desloc_inicio: `${m.deslocInicioMin} minutes`,
    p_desloc_fim: `${m.deslocFimMin} minutes`,
    p_limpar_observacoes: m.observacoes === null,
    p_limpar_cliente: m.cliente_id === null,
    p_paciente: m.paciente ?? null,
    p_limpar_paciente: m.paciente === null,
  }
}
