import { describe, expect, test } from 'vitest'
import { acoesDoPainel, mesclarPedido } from '@/lib/cancelamentos/regras'
import { topicoUnico } from '@/lib/realtime'
import type { PedidoCancelamento } from '@/lib/types/domain'

const base = { editavel: true, aceite: false, emAndamento: false, temPedido: false }

describe('acoesDoPainel', () => {
  test('admin e secretária com pedido pendente decidem e continuam podendo editar', () => {
    for (const role of ['admin', 'secretaria'] as const) {
      const a = acoesDoPainel({ ...base, role, temPedido: true })
      expect(a).toMatchObject({ decidir: true, editar: true, cancelarDireto: false })
    }
  })

  test('admin e secretária sem pedido cancelam direto e editam', () => {
    expect(acoesDoPainel({ ...base, role: 'secretaria', aceite: true })).toMatchObject({ decidir: false, cancelarDireto: true, editar: true })
  })

  test('profissional com pedido só desiste (não edita)', () => {
    expect(acoesDoPainel({ ...base, role: 'profissional', temPedido: true, aceite: true })).toEqual({
      decidir: false, desistir: true, solicitar: false, cancelarDireto: false, editar: false, avisoEmAndamento: false,
    })
  })

  test('profissional com menos de 24h solicita; com mais, cancela direto', () => {
    expect(acoesDoPainel({ ...base, role: 'profissional', aceite: true })).toMatchObject({ solicitar: true, cancelarDireto: false, editar: true })
    expect(acoesDoPainel({ ...base, role: 'profissional' })).toMatchObject({ solicitar: false, cancelarDireto: true, editar: true })
  })

  test('profissional com reserva em andamento vê só o aviso', () => {
    expect(acoesDoPainel({ ...base, role: 'profissional', aceite: true, emAndamento: true })).toMatchObject({
      avisoEmAndamento: true, solicitar: false, cancelarDireto: false,
    })
  })

  test('pedido de reserva em andamento não é mais decidido', () => {
    expect(acoesDoPainel({ ...base, role: 'admin', temPedido: true, emAndamento: true }).decidir).toBe(false)
  })
})

describe('mesclarPedido', () => {
  const p = (id: string, status: PedidoCancelamento['status']) => ({ id, status }) as PedidoCancelamento
  test('pendente entra (ou substitui); decidido sai da lista de pendentes', () => {
    const lista = [p('a', 'pendente')]
    expect(mesclarPedido(lista, p('b', 'pendente')).map((x) => x.id)).toEqual(['a', 'b'])
    expect(mesclarPedido(lista, p('a', 'pendente'))).toHaveLength(1)
    expect(mesclarPedido(lista, p('a', 'desistido'))).toEqual([])
  })
})

describe('topicoUnico', () => {
  test('cada assinatura tem um tópico próprio (o cliente reaproveita canais de mesmo nome)', () => {
    const a = topicoUnico('sino')
    expect(a.startsWith('sino-')).toBe(true)
    expect(topicoUnico('sino')).not.toBe(a)
  })
})
