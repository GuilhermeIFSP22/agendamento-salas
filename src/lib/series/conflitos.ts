import { ocupadosDoDia, opcoesFim, opcoesInicio, paraHora, paraMinutos, type DisponibilidadeInput, type Ocupado } from '@/lib/reservas/disponibilidade'

/** Reserva confirmada de qualquer sala (inicio/fim em ISO). */
export type OcupadoSala = { sala_id: string; inicio: string; fim: string }

/** Data da série cujo horário está ocupado na sala escolhida. */
export type ConflitoSerie = {
  data: string
  /** Intervalos ocupados na sala escolhida, nesse dia (minutos desde 00:00, hora de SP). */
  ocupadosSala: Ocupado[]
  /** Outras salas (ativas) livres no horário da série, nesse dia. */
  salasLivres: string[]
}

const sobrepoe = (ini: number, fim: number, ocupados: Ocupado[]) => ocupados.some((o) => ini < o.fim && fim > o.inicio)

function ocupadosDaSala(todos: OcupadoSala[], salaId: string, data: string): Ocupado[] {
  const daSala = todos.filter((o) => o.sala_id === salaId).map((o, i) => ({ id: String(i), inicio: o.inicio, fim: o.fim, status: 'confirmada' }))
  return ocupadosDoDia(daSala, data)
}

/** Datas em que o horário da série bate com outra reserva na sala escolhida, com as salas livres nesse horário. */
export function conflitosDaSerie(p: {
  datas: string[]
  salaId: string
  horaInicio: string
  horaFim: string
  /** Salas que podem receber a sessão (já filtradas: ativas e visíveis). */
  salas: string[]
  ocupados: OcupadoSala[]
}): ConflitoSerie[] {
  const ini = paraMinutos(p.horaInicio)
  const fim = paraMinutos(p.horaFim)
  return p.datas.flatMap((data) => {
    const ocupadosSala = ocupadosDaSala(p.ocupados, p.salaId, data)
    if (!sobrepoe(ini, fim, ocupadosSala)) return []
    const salasLivres = p.salas.filter((s) => s !== p.salaId && !sobrepoe(ini, fim, ocupadosDaSala(p.ocupados, s, data)))
    return [{ data, ocupadosSala, salasLivres }]
  })
}

/**
 * Horário livre na mesma sala com a mesma duração, o mais perto possível do original.
 * Sem um encaixe com a mesma duração, o primeiro início livre e o maior fim possível.
 */
export function horarioAlternativo(disp: DisponibilidadeInput, horaInicio: string, horaFim: string): { inicio: string; fim: string } | null {
  const inicios = opcoesInicio(disp)
  if (!inicios.length) return null
  const original = paraMinutos(horaInicio)
  const duracao = paraMinutos(horaFim) - original
  const porProximidade = [...inicios].sort((a, b) => Math.abs(paraMinutos(a) - original) - Math.abs(paraMinutos(b) - original))
  for (const ini of porProximidade) {
    const alvo = paraHora(paraMinutos(ini) + duracao)
    if (opcoesFim(ini, disp).includes(alvo)) return { inicio: ini, fim: alvo }
  }
  const fins = opcoesFim(porProximidade[0], disp)
  return { inicio: porProximidade[0], fim: fins[fins.length - 1] }
}
