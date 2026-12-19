import { format } from 'date-fns'
import { toSaoPauloDate } from './calendar'

type Dados = {
  sala_id?: string
  titulo?: string
  inicio?: string
  fim?: string
  cliente_id?: string | null
  observacoes?: string | null
}

const faixa = (d: Dados) =>
  `${format(toSaoPauloDate(d.inicio!), 'dd/MM HH:mm')}–${format(toSaoPauloDate(d.fim!), 'HH:mm')}`

/** Lista legível das mudanças entre duas versões de uma reserva. */
export function descreverAlteracao(antes: Dados, depois: Dados, salas: { id: string; nome: string }[]): string[] {
  const nomeSala = (id?: string) => salas.find((s) => s.id === id)?.nome ?? 'sala removida'
  const out: string[] = []
  if (antes.inicio && depois.inicio && (Date.parse(antes.inicio) !== Date.parse(depois.inicio) || Date.parse(antes.fim!) !== Date.parse(depois.fim!))) {
    out.push(`Horário: ${faixa(antes)} → ${faixa(depois)}`)
  }
  if (antes.sala_id !== depois.sala_id) out.push(`Sala: ${nomeSala(antes.sala_id)} → ${nomeSala(depois.sala_id)}`)
  if (antes.titulo !== depois.titulo) out.push(`Título: ${antes.titulo} → ${depois.titulo}`)
  if ((antes.cliente_id ?? null) !== (depois.cliente_id ?? null)) out.push('Cliente alterado')
  if ((antes.observacoes ?? null) !== (depois.observacoes ?? null)) out.push('Observações alteradas')
  return out
}
