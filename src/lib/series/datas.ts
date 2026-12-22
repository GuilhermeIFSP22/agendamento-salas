import type { Frequencia, Unidade } from '@/lib/types/domain'

/**
 * Regras de datas das séries. Trabalha só com datas de calendário (yyyy-MM-dd),
 * sem fuso: as contas usam UTC para não sofrer com horário de verão da máquina.
 * Espelha a geração feita no banco (criar_serie).
 */

export type DataSerie = { data: string; existe: boolean }

/** Regra completa; uma `Frequencia` sozinha vale como regra simples. */
export type RegraSerie = { frequencia: Frequencia; intervalo?: number; unidade?: Unidade | null; dias_semana?: number[] | null }
export type Regra = Frequencia | RegraSerie

/** Dia de funcionamento (usado pela diária). Padrão: todos os dias. */
export type Aberto = (data: string) => boolean

const DIA_MS = 86_400_000
const MAX_ITER = 5000
const DIAS_PLURAL = ['domingos', 'segundas', 'terças', 'quartas', 'quintas', 'sextas', 'sábados']

const regraDe = (r: Regra): RegraSerie => (typeof r === 'string' ? { frequencia: r } : r)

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

const somaDias = (data: string, n: number) => iso(utc(data) + n * DIA_MS)
const diaDaSemana = (data: string) => new Date(utc(data)).getUTCDay()

function diasNoMes(ano: number, mes0: number): number {
  return new Date(Date.UTC(ano, mes0 + 1, 0)).getUTCDate()
}

/** Mesmo dia de `inicio`, `meses` meses depois; sem o dia no mês → existe=false com o dia 1º. */
function mesmoDiaEmMeses(inicio: string, meses: number): DataSerie {
  const [a, m, d] = partes(inicio)
  const alvo = new Date(Date.UTC(a, m - 1 + meses, 1))
  const ano = alvo.getUTCFullYear()
  const mes0 = alvo.getUTCMonth()
  if (d > diasNoMes(ano, mes0)) return { data: iso(alvo.getTime()), existe: false }
  return { data: iso(Date.UTC(ano, mes0, d)), existe: true }
}

/** Ocorrências previstas em ordem crescente (infinitas; quem consome decide onde parar). */
function* ocorrencias(regra: Regra, inicio: string, aberto: Aberto): Generator<DataSerie> {
  const r = regraDe(regra)
  const n = Math.max(1, r.intervalo ?? 1)
  switch (r.frequencia) {
    case 'diaria':
      for (let k = 0; k < MAX_ITER; k++) {
        const data = somaDias(inicio, k)
        if (aberto(data)) yield { data, existe: true }
      }
      return
    case 'semanal':
    case 'quinzenal': {
      const passo = r.frequencia === 'semanal' ? 7 : 14
      for (let k = 0; k < MAX_ITER; k++) yield { data: somaDias(inicio, k * passo), existe: true }
      return
    }
    case 'mensal':
      for (let k = 0; k < MAX_ITER; k++) yield mesmoDiaEmMeses(inicio, k)
      return
    case 'anual':
      for (let k = 0; k < MAX_ITER; k++) yield mesmoDiaEmMeses(inicio, 12 * k)
      return
    case 'personalizada':
      if (r.unidade === 'dia') {
        for (let k = 0; k < MAX_ITER; k++) yield { data: somaDias(inicio, k * n), existe: true }
      } else if (r.unidade === 'mes') {
        for (let k = 0; k < MAX_ITER; k++) yield mesmoDiaEmMeses(inicio, k * n)
      } else if (r.unidade === 'semana' && r.dias_semana?.length) {
        // Semanas começando na segunda da semana do início, a cada N semanas.
        const segunda = somaDias(inicio, -((diaDaSemana(inicio) + 6) % 7))
        const ordem = [...new Set(r.dias_semana)].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7))
        for (let k = 0; k < MAX_ITER; k++) {
          for (const dow of ordem) {
            const data = somaDias(segunda, k * 7 * n + ((dow + 6) % 7))
            if (data >= inicio) yield { data, existe: true }
          }
        }
      }
      return
  }
}

/** Todas as ocorrências previstas entre início e fim (inclusive). */
export function gerarDatas(regra: Regra, inicio: string, fim: string, aberto: Aberto = () => true): DataSerie[] {
  const out: DataSerie[] = []
  for (const o of ocorrencias(regra, inicio, aberto)) {
    if (o.data > fim) break
    out.push(o)
  }
  return out
}

/** Data da n-ésima sessão. Datas inexistentes (dia que não há no mês) não contam como sessão. */
export function dataFimPorSessoes(regra: Regra, inicio: string, n: number, aberto: Aberto = () => true): string {
  let contadas = 0
  let ultima = inicio
  for (const o of ocorrencias(regra, inicio, aberto)) {
    if (!o.existe) continue
    contadas++
    ultima = o.data
    if (contadas >= Math.max(1, n)) break
  }
  return ultima
}

/** Último dia permitido: início + 12 meses (sem o dia no mês, o último dia do mês, como no Postgres). */
export function limiteFim(inicio: string): string {
  const [a, m, d] = partes(inicio)
  const alvo = new Date(Date.UTC(a, m - 1 + 12, 1))
  const ano = alvo.getUTCFullYear()
  const mes0 = alvo.getUTCMonth()
  return iso(Date.UTC(ano, mes0, Math.min(d, diasNoMes(ano, mes0))))
}

function ddmm(data: string): string {
  const [, m, d] = partes(data)
  return `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}`
}

const listaDias = (dias: number[]) => {
  const nomes = [...new Set(dias)].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map((d) => DIAS_PLURAL[d])
  return nomes.length <= 1 ? (nomes[0] ?? '') : `${nomes.slice(0, -1).join(', ')} e ${nomes[nomes.length - 1]}`
}

/** Descrição curta da regra, ex.: "a cada 3 semanas, terças". */
export function descreverRegra(regra: Regra, inicio: string): string {
  const r = regraDe(regra)
  const diaSemana = DIAS_PLURAL[diaDaSemana(inicio)]
  const n = Math.max(1, r.intervalo ?? 1)
  switch (r.frequencia) {
    case 'diaria':
      return 'todos os dias de funcionamento'
    case 'semanal':
      return diaSemana
    case 'quinzenal':
      return `a cada 2 semanas, ${diaSemana}`
    case 'mensal':
      return `todo dia ${partes(inicio)[2]}`
    case 'anual':
      return `todo ano em ${ddmm(inicio)}`
    case 'personalizada':
      if (r.unidade === 'semana') return `${n === 1 ? 'toda semana' : `a cada ${n} semanas`}, ${listaDias(r.dias_semana ?? [])}`
      if (r.unidade === 'mes') return `${n === 1 ? 'todo mês' : `a cada ${n} meses`}, dia ${partes(inicio)[2]}`
      return n === 1 ? 'todos os dias' : `a cada ${n} dias`
  }
}

/** Texto da prévia, ex.: "4 sessões · terças, 10:00–11:00 · de 05/03 a 26/03". */
export function previaSerie(
  regra: Regra,
  inicio: string,
  fim: string,
  horaIni: string,
  horaFim: string,
  aberto: Aberto = () => true,
): string {
  const datas = gerarDatas(regra, inicio, fim, aberto).filter((d) => d.existe)
  const n = datas.length
  const partesTexto = [`${n} ${n === 1 ? 'sessão' : 'sessões'}`, `${descreverRegra(regra, inicio)}, ${horaIni}–${horaFim}`]
  if (n > 0) partesTexto.push(`de ${ddmm(datas[0].data)} a ${ddmm(datas[n - 1].data)}`)
  return partesTexto.join(' · ')
}
