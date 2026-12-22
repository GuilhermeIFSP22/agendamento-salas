import type { Frequencia } from '@/lib/types/domain'

/**
 * Regras de datas das séries. Trabalha só com datas de calendário (yyyy-MM-dd),
 * sem fuso: as contas usam UTC para não sofrer com horário de verão da máquina.
 */

export type DataSerie = { data: string; existe: boolean }

const DIA_MS = 86_400_000
const PASSO_DIAS: Record<Exclude<Frequencia, 'mensal'>, number> = { semanal: 7, quinzenal: 14 }
const DIAS_PLURAL = ['domingos', 'segundas', 'terças', 'quartas', 'quintas', 'sextas', 'sábados']

function partes(iso: string): [number, number, number] {
  const [a, m, d] = iso.split('-').map(Number)
  return [a, m, d]
}

function utc(iso: string): number {
  const [a, m, d] = partes(iso)
  return Date.UTC(a, m - 1, d)
}

function iso(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10)
}

function diasNoMes(ano: number, mes0: number): number {
  return new Date(Date.UTC(ano, mes0 + 1, 0)).getUTCDate()
}

/** k-ésima ocorrência (0 = início). No mensal, devolve existe=false e o dia 1º quando o mês não tem o dia. */
function ocorrencia(f: Frequencia, inicio: string, k: number): DataSerie {
  if (f !== 'mensal') return { data: iso(utc(inicio) + k * PASSO_DIAS[f] * DIA_MS), existe: true }
  const [a, m, d] = partes(inicio)
  const alvo = new Date(Date.UTC(a, m - 1 + k, 1))
  const ano = alvo.getUTCFullYear()
  const mes0 = alvo.getUTCMonth()
  if (d > diasNoMes(ano, mes0)) return { data: iso(alvo.getTime()), existe: false }
  return { data: iso(Date.UTC(ano, mes0, d)), existe: true }
}

/** Todas as ocorrências previstas entre início e fim (inclusive). */
export function gerarDatas(f: Frequencia, inicio: string, fim: string): DataSerie[] {
  const out: DataSerie[] = []
  for (let k = 0; ; k++) {
    const o = ocorrencia(f, inicio, k)
    if (o.data > fim) break
    out.push(o)
  }
  return out
}

/** Data da n-ésima sessão. No mensal, meses sem o dia não contam como sessão. */
export function dataFimPorSessoes(f: Frequencia, inicio: string, n: number): string {
  let contadas = 0
  let ultima = inicio
  for (let k = 0; contadas < Math.max(1, n); k++) {
    const o = ocorrencia(f, inicio, k)
    if (!o.existe) continue
    contadas++
    ultima = o.data
  }
  return ultima
}

/** Último dia permitido: início + 6 meses (sem o dia no mês, o último dia do mês, como no Postgres). */
export function limiteFim(inicio: string): string {
  const [a, m, d] = partes(inicio)
  const alvo = new Date(Date.UTC(a, m - 1 + 6, 1))
  const ano = alvo.getUTCFullYear()
  const mes0 = alvo.getUTCMonth()
  return iso(Date.UTC(ano, mes0, Math.min(d, diasNoMes(ano, mes0))))
}

function ddmm(data: string): string {
  const [, m, d] = partes(data)
  return `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}`
}

/** Texto da prévia, ex.: "4 sessões · terças, 10:00–11:00 · de 05/03 a 26/03". */
export function previaSerie(f: Frequencia, inicio: string, fim: string, horaIni: string, horaFim: string): string {
  const datas = gerarDatas(f, inicio, fim).filter((d) => d.existe)
  const n = datas.length
  const quantidade = `${n} ${n === 1 ? 'sessão' : 'sessões'}`
  const diaSemana = DIAS_PLURAL[new Date(utc(inicio)).getUTCDay()]
  const quando =
    f === 'semanal' ? diaSemana : f === 'quinzenal' ? `a cada 2 semanas, ${diaSemana}` : `todo dia ${partes(inicio)[2]}`
  const partesTexto = [quantidade, `${quando}, ${horaIni}–${horaFim}`]
  if (n > 0) partesTexto.push(`de ${ddmm(datas[0].data)} a ${ddmm(datas[n - 1].data)}`)
  return partesTexto.join(' · ')
}
