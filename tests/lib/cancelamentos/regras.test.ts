import { describe, expect, test } from 'vitest'
import {
  contarNaoVistos,
  contarPendentes,
  ordenarPedidos,
  precisaAceite,
  ROTULO_STATUS,
  statusEfetivo,
  type PedidoComReserva,
} from '@/lib/cancelamentos/regras'

const now = new Date('2030-03-05T12:00:00Z')
const h = (horas: number) => new Date(now.getTime() + horas * 3600_000).toISOString()

describe('precisaAceite', () => {
  test('menos de 24h para começar', () => {
    expect(precisaAceite(h(2), h(3), now)).toBe(true)
    expect(precisaAceite(h(23.5), h(24.5), now)).toBe(true)
  })
  test('24h ou mais: cancela direto', () => {
    expect(precisaAceite(h(24), h(25), now)).toBe(false)
    expect(precisaAceite(h(48), h(49), now)).toBe(false)
  })
  test('em andamento exige aceite; encerrada não', () => {
    expect(precisaAceite(h(-1), h(1), now)).toBe(true)
    expect(precisaAceite(h(-2), h(-1), now)).toBe(false)
  })
})

describe('statusEfetivo', () => {
  test('pendente com reserva já iniciada vira expirado', () => {
    expect(statusEfetivo('pendente', h(-0.1), now)).toBe('expirado')
    expect(statusEfetivo('pendente', h(1), now)).toBe('pendente')
  })
  test('decididos não mudam', () => {
    expect(statusEfetivo('aceito', h(-5), now)).toBe('aceito')
    expect(statusEfetivo('recusado', h(5), now)).toBe('recusado')
  })
  test('rótulos', () => {
    expect(ROTULO_STATUS).toMatchObject({ pendente: 'Pendente', aceito: 'Aceito', recusado: 'Recusado', desistido: 'Desistiu', expirado: 'Expirado' })
  })
})

const p = (id: string, status: PedidoComReserva['status'], inicioH: number, criadoH: number, visto = false): PedidoComReserva => ({
  id,
  reserva_id: `r-${id}`,
  cliente_id: 'c',
  solicitado_por: 'u',
  motivo: null,
  status,
  decidido_por: null,
  decidido_por_perfil: null,
  decidido_em: null,
  motivo_recusa: null,
  visto_pelo_solicitante: visto,
  created_at: h(criadoH),
  reserva: { inicio: h(inicioH), fim: h(inicioH + 1), sala_id: 's', titulo: 'T' },
})

describe('listas e contadores', () => {
  const pedidos = [
    p('aceito-antigo', 'aceito', -48, -50, true),
    p('pend-tarde', 'pendente', 5, -1),
    p('recusado-novo', 'recusado', 10, -0.5),
    p('pend-cedo', 'pendente', 2, -2),
    p('expirado', 'pendente', -1, -3),
  ]

  test('pendentes primeiro (por início), depois os mais recentes', () => {
    expect(ordenarPedidos(pedidos, now).map((x) => x.id)).toEqual([
      'pend-cedo',
      'pend-tarde',
      'recusado-novo',
      'expirado',
      'aceito-antigo',
    ])
  })

  test('contarPendentes ignora expirados', () => {
    expect(contarPendentes(pedidos, now)).toBe(2)
  })

  test('contarNaoVistos conta decididos e expirados ainda não vistos', () => {
    expect(contarNaoVistos(pedidos, now)).toBe(2)
  })
})

describe('validarDecisao', () => {
  test('recusar exige motivo preenchido', async () => {
    const { validarDecisao } = await import('@/lib/cancelamentos/regras')
    expect(validarDecisao(false, null)).toEqual({ ok: false, error: 'Informe o motivo da recusa.' })
    expect(validarDecisao(false, '   ')).toEqual({ ok: false, error: 'Informe o motivo da recusa.' })
    expect(validarDecisao(false, '  sem acordo  ')).toEqual({ ok: true, motivo: 'sem acordo' })
  })

  test('motivo acima de 500 caracteres é recusado', async () => {
    const { validarDecisao } = await import('@/lib/cancelamentos/regras')
    expect(validarDecisao(false, 'x'.repeat(501))).toEqual({ ok: false, error: 'O motivo pode ter até 500 caracteres.' })
  })

  test('aceitar não exige motivo', async () => {
    const { validarDecisao } = await import('@/lib/cancelamentos/regras')
    expect(validarDecisao(true, null)).toEqual({ ok: true, motivo: null })
  })
})

describe('histórico de cancelamentos', () => {
  const p = (id: string, status: string, inicio: string, decidido_em: string | null = null) =>
    ({ id, status, decidido_em, created_at: '2030-01-01T12:00:00Z', reserva: { inicio, fim: inicio, sala_id: 's', titulo: 't' } }) as unknown as PedidoComReserva

  test('contagem por status efetivo (pendente com reserva iniciada conta como expirado)', async () => {
    const { contarHistorico } = await import('@/lib/cancelamentos/regras')
    const agora = new Date('2030-03-10T12:00:00Z')
    const lista = [
      p('a', 'aceito', '2030-03-01T12:00:00Z'),
      p('b', 'recusado', '2030-03-02T12:00:00Z'),
      p('c', 'recusado', '2030-02-02T12:00:00Z'),
      p('d', 'pendente', '2030-03-05T12:00:00Z'),
      p('e', 'desistido', '2030-03-20T12:00:00Z'),
    ]
    expect(contarHistorico(lista, agora)).toEqual({ todos: 5, aceito: 1, recusado: 2, desistido: 1, expirado: 1 })
  })

  test('agrupa por mês da reserva, do mais recente para o mais antigo', async () => {
    const { agruparPorMes } = await import('@/lib/cancelamentos/regras')
    const grupos = agruparPorMes([
      p('a', 'aceito', '2030-03-01T12:00:00Z'),
      p('c', 'recusado', '2030-02-02T12:00:00Z'),
      p('b', 'recusado', '2030-03-20T12:00:00Z'),
    ])
    expect(grupos.map((g) => [g.titulo, g.pedidos.map((x) => x.id)])).toEqual([
      ['março de 2030', ['b', 'a']],
      ['fevereiro de 2030', ['c']],
    ])
  })
})
