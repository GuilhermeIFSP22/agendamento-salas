import { describe, expect, test } from 'vitest'
import { itensDoSino, type PedidoDoSino, type SolicitacaoDoSino } from '@/lib/notificacoes/sino'

const agora = new Date('2030-03-05T12:00:00Z') // 09:00 em São Paulo
const h = (horas: number) => new Date(agora.getTime() + horas * 3600_000).toISOString()

const pedido = (p: Partial<PedidoDoSino> & { id: string }): PedidoDoSino => ({
  reserva_id: 'r',
  cliente_id: 'c',
  solicitado_por: 'u',
  motivo: null,
  status: 'pendente',
  decidido_por: null,
  decidido_por_perfil: null,
  decidido_em: null,
  motivo_recusa: null,
  visto_pelo_solicitante: false,
  created_at: h(-1),
  reserva: { inicio: h(5), fim: h(6), sala_id: 's', titulo: 'Atendimento', sala: { nome: 'Sala 5' } },
  cliente: { nome: 'Ana Souza' },
  ...p,
})

const acesso: SolicitacaoDoSino = { id: 'a1', nome: 'Bruno Lima', created_at: '2030-03-05T10:30:00Z' }

describe('itensDoSino — admin', () => {
  test('lista cancelamentos pendentes e pedidos de acesso, com resumo curto', () => {
    const itens = itensDoSino('admin', [pedido({ id: 'p1' })], [acesso], agora)
    expect(itens).toEqual([
      {
        chave: 'cancelamento-p1',
        tipo: 'Cancelamento',
        resumo: 'Ana Souza quer cancelar “Atendimento” · Sala 5 · 05/03 14:00',
        href: '/cancelamentos',
      },
      {
        chave: 'acesso-a1',
        tipo: 'Pedido de acesso',
        resumo: 'Bruno Lima pediu acesso ao sistema · 05/03 07:30',
        href: '/admin/clientes',
      },
    ])
  })

  test('cancelamentos mais urgentes (reserva começa antes) vêm primeiro', () => {
    const itens = itensDoSino('admin', [pedido({ id: 'tarde', reserva: { ...pedido({ id: 'x' }).reserva, inicio: h(20) } }), pedido({ id: 'cedo' })], [], agora)
    expect(itens.map((i) => i.chave)).toEqual(['cancelamento-cedo', 'cancelamento-tarde'])
  })

  test('ignora pedidos já decididos e os expirados (reserva já começou)', () => {
    const itens = itensDoSino(
      'admin',
      [pedido({ id: 'aceito', status: 'aceito' }), pedido({ id: 'expirado', reserva: { ...pedido({ id: 'x' }).reserva, inicio: h(-1) } })],
      [],
      agora,
    )
    expect(itens).toEqual([])
  })

  test('sem cliente ou sala conhecidos, o resumo continua legível', () => {
    const [item] = itensDoSino('admin', [pedido({ id: 'p', cliente: null, reserva: { ...pedido({ id: 'x' }).reserva, sala: null } })], [], agora)
    expect(item.resumo).toBe('O profissional quer cancelar “Atendimento” · 05/03 14:00')
  })
})

describe('itensDoSino — secretária', () => {
  test('não mostra pedidos de acesso (só o admin aprova)', () => {
    const itens = itensDoSino('secretaria', [pedido({ id: 'p1' })], [acesso], agora)
    expect(itens.map((i) => i.tipo)).toEqual(['Cancelamento'])
  })
})

describe('itensDoSino — profissional', () => {
  test('mostra as decisões ainda não vistas', () => {
    const itens = itensDoSino(
      'profissional',
      [
        pedido({ id: 'a', status: 'aceito' }),
        pedido({ id: 'r', status: 'recusado' }),
        pedido({ id: 'e', reserva: { ...pedido({ id: 'x' }).reserva, inicio: h(-1) } }),
        pedido({ id: 'pend' }),
      ],
      [acesso],
      agora,
    )
    expect(itens.map((i) => i.resumo)).toEqual([
      'Cancelamento de “Atendimento” (05/03 14:00) foi aceito',
      'Cancelamento de “Atendimento” (05/03 14:00) foi recusado',
      'Cancelamento de “Atendimento” (05/03 08:00) expirou sem decisão',
    ])
    expect(itens.every((i) => i.href === '/cancelamentos')).toBe(true)
  })
})
