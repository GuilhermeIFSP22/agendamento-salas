import { formatMoeda } from '@/lib/dashboard/periodos'
import type { Sala } from '@/lib/types/domain'

export type ValorMensal = { vigente_desde: string; valor: number }

/** Valor mensal vigente no dia (yyyy-MM-dd): a versão com a maior data que não passa do dia. */
export function valorVigente(versoes: ValorMensal[], dia: string): number | null {
  let melhor: ValorMensal | null = null
  for (const v of versoes) {
    if (v.vigente_desde <= dia && (!melhor || v.vigente_desde > melhor.vigente_desde)) melhor = v
  }
  return melhor ? melhor.valor : null
}

/** Rótulo da coluna "Valor": por hora para Sublocatário, mensal para Locatário. */
export function rotuloValorSala(
  categoria: Sala['categoria'],
  valorHora: number | null,
  mensalHoje: number | null,
): string {
  if (categoria === 'sublocatario') return valorHora == null ? '—' : `${formatMoeda(valorHora)} / hora`
  return mensalHoje == null ? '—' : `${formatMoeda(mensalHoje)} / mês`
}
