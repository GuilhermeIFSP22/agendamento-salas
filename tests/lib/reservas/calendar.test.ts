import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import { fromSaoPauloDate, gridRange, isDiaAberto, toCalendarEvent, toOcupadoEvent, toSaoPauloDate } from '@/lib/reservas/calendar'
import type { Reserva, Sala } from '@/lib/types/domain'

const tzOriginal = process.env.TZ
beforeAll(() => {
  process.env.TZ = 'Asia/Tokyo' // navegador em outro fuso
})
afterAll(() => {
  process.env.TZ = tzOriginal
})

describe('fuso de São Paulo', () => {
  test('11:00Z aparece como 08:00 na grade mesmo com navegador em Tóquio', () => {
    const d = toSaoPauloDate('2030-03-05T11:00:00Z')
    expect([d.getDate(), d.getHours(), d.getMinutes()]).toEqual([5, 8, 0])
  })

  test('volta para o instante UTC correto ao salvar', () => {
    const d = toSaoPauloDate('2030-03-05T11:00:00Z')
    expect(fromSaoPauloDate(d)).toBe('2030-03-05T11:00:00.000Z')
  })
})

describe('toCalendarEvent', () => {
  const sala: Sala = {
    id: 's1', nome: 'Sala 1', capacidade: 4, descricao: null, cor: '#ff0000', categoria: 'locatario',
    ativa: true, ativa_desde: '2025-01-01', desativada_em: null,
  }
  const reserva: Reserva = {
    id: 'r1', sala_id: 's1', cliente_id: 'c1', titulo: 'Reunião', observacoes: null,
    inicio: '2030-03-05T11:00:00+00:00', fim: '2030-03-05T12:00:00+00:00', status: 'confirmada',
    criado_por: 'u1', cancelado_em: null, cancelado_por: null, created_at: '', updated_at: '',
  }

  test('mapeia sala, cor, título e horário em SP', () => {
    const e = toCalendarEvent(reserva, [sala], { id: 'u1', role: 'profissional', cliente_id: 'c1' }, new Date('2030-03-01T00:00:00Z'))
    expect(e).toMatchObject({ id: 'r1', title: 'Reunião', resourceId: 's1', color: '#ff0000', editable: true })
    expect(e.start.getHours()).toBe(8)
    expect(e.end.getHours()).toBe(9)
  })

  test('reserva de outro cliente não é editável para o profissional', () => {
    const e = toCalendarEvent(reserva, [sala], { id: 'outro', role: 'profissional', cliente_id: 'c2' }, new Date('2030-03-01T00:00:00Z'))
    expect(e.editable).toBe(false)
  })

  test('reserva com pedido de cancelamento pendente ganha a marca no título', () => {
    const user = { id: 'u1', role: 'admin' as const, cliente_id: null }
    const agora = new Date('2030-03-01T00:00:00Z')
    expect(toCalendarEvent(reserva, [sala], user, agora).pedidoPendente).toBe(false)
    const e = toCalendarEvent(reserva, [sala], user, agora, true)
    expect(e).toMatchObject({ pedidoPendente: true, title: 'Cancelamento solicitado · Reunião' })
  })
})

describe('gridRange e isDiaAberto', () => {
  const horarios = { '0': null, '1': ['08:00', '18:00'], '2': ['07:30', '18:00'], '6': ['09:00', '13:00'] } as const

  test('grade vai da menor abertura ao maior fechamento', () => {
    const { min, max } = gridRange(horarios as never)
    expect([min.getHours(), min.getMinutes(), max.getHours(), max.getMinutes()]).toEqual([7, 30, 18, 0])
  })

  test('sem horários usa 08–18', () => {
    const { min, max } = gridRange({})
    expect([min.getHours(), max.getHours()]).toEqual([8, 18])
  })

  test('domingo fechado; segunda aberta; fechamento fecha o dia', () => {
    expect(isDiaAberto(horarios as never, [], new Date(2030, 2, 3))).toBe(false) // domingo
    expect(isDiaAberto(horarios as never, [], new Date(2030, 2, 4))).toBe(true) // segunda
    expect(isDiaAberto(horarios as never, ['2030-03-04'], new Date(2030, 2, 4))).toBe(false)
  })
})

describe('horariosVigentes', () => {
  test('escolhe a versão de maior vigência que já começou', async () => {
    const { horariosVigentes } = await import('@/lib/reservas/calendar')
    const v = [
      { id: 'a', vigente_desde: '2020-01-01', horarios: { '1': ['08:00', '18:00'] as [string, string] } },
      { id: 'b', vigente_desde: '2030-04-01', horarios: { '1': ['09:00', '17:00'] as [string, string] } },
    ]
    expect(horariosVigentes(v, new Date(2030, 2, 31))).toBe(v[0].horarios)
    expect(horariosVigentes(v, new Date(2030, 3, 1))).toBe(v[1].horarios)
    expect(horariosVigentes([], new Date(2030, 3, 1))).toEqual({})
  })
})

describe('visibleRange', () => {
  test('dia, semana (seg–dom), mês (semanas completas) e lista (30 dias)', async () => {
    const { visibleRange } = await import('@/lib/reservas/calendar')
    const d = new Date(2030, 2, 6, 15, 0) // quarta 06/03/2030
    const fmt = (r: { start: Date; end: Date }) => [r.start.toDateString(), r.end.toDateString()]
    expect(fmt(visibleRange('day', d))).toEqual([new Date(2030, 2, 6).toDateString(), new Date(2030, 2, 7).toDateString()])
    expect(fmt(visibleRange('week', d))).toEqual([new Date(2030, 2, 4).toDateString(), new Date(2030, 2, 11).toDateString()])
    expect(fmt(visibleRange('month', d))).toEqual([new Date(2030, 1, 25).toDateString(), new Date(2030, 3, 1).toDateString()])
    expect(fmt(visibleRange('agenda', d))).toEqual([new Date(2030, 2, 6).toDateString(), new Date(2030, 3, 5).toDateString()])
  })
})

describe('toOcupadoEvent', () => {
  test('bloco sem detalhes, não editável', () => {
    const e = toOcupadoEvent({ sala_id: 's1', inicio: '2030-03-05T13:00:00Z', fim: '2030-03-05T14:00:00Z' })
    expect(e.title).toBe('Ocupado')
    expect(e.editable).toBe(false)
    expect(e.ocupado).toBe(true)
    expect(e.reserva).toBeNull()
    expect(e.resourceId).toBe('s1')
    expect(e.id).toBe('ocupado-s1-2030-03-05T13:00:00Z')
  })
})

describe('paciente no bloco da agenda', () => {
  test('título do bloco inclui o nome do paciente', () => {
    const sala = { id: 's1', nome: 'Sala 1', capacidade: 4, descricao: null, cor: '#ff0000', ativa: true, ativa_desde: '2025-01-01', desativada_em: null } as never
    const r = {
      id: 'r1', sala_id: 's1', cliente_id: null, titulo: 'Sessão', observacoes: null, paciente: 'Maria Souza',
      inicio: '2030-03-05T11:00:00+00:00', fim: '2030-03-05T12:00:00+00:00', status: 'confirmada',
      criado_por: 'u1', cancelado_em: null, cancelado_por: null, created_at: '', updated_at: '',
    } as never
    expect(toCalendarEvent(r, [sala], { id: 'u1', role: 'admin' } as never, new Date('2030-03-01T00:00:00Z')).title).toBe('Sessão · Maria Souza')
  })
})
