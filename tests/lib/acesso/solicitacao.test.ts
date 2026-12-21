import { describe, expect, test } from 'vitest'
import { hashIp, ipDaRequisicao, MENSAGEM_PEDIDO_ENVIADO, solicitacaoSchema } from '@/lib/acesso/solicitacao'

describe('solicitacaoSchema', () => {
  test('normaliza o e-mail', () => {
    const r = solicitacaoSchema.parse({ nome: ' Ana ', email: ' Ana@X.com ', telefone: '(11) 99999-0000' })
    expect(r).toEqual({ nome: 'Ana', email: 'ana@x.com', telefone: '(11) 99999-0000' })
  })

  test('rejeita telefone curto', () => {
    expect(solicitacaoSchema.safeParse({ nome: 'Ana', email: 'a@x.com', telefone: '1234' }).success).toBe(false)
  })

  test('rejeita nome vazio e e-mail inválido', () => {
    expect(solicitacaoSchema.safeParse({ nome: '  ', email: 'a@x.com', telefone: '11999990000' }).success).toBe(false)
    expect(solicitacaoSchema.safeParse({ nome: 'Ana', email: 'nao-e-email', telefone: '11999990000' }).success).toBe(false)
  })
})

describe('hashIp', () => {
  test('é determinístico e depende do segredo', () => {
    expect(hashIp('1.1.1.1', 's')).toBe(hashIp('1.1.1.1', 's'))
    expect(hashIp('1.1.1.1', 's')).not.toBe(hashIp('1.1.1.1', 'outro'))
    expect(hashIp('1.1.1.1', 's')).toMatch(/^[0-9a-f]{64}$/)
  })
})

describe('ipDaRequisicao', () => {
  test('pega o primeiro IP do x-forwarded-for', () => {
    expect(ipDaRequisicao(new Headers({ 'x-forwarded-for': '1.1.1.1, 2.2.2.2' }))).toBe('1.1.1.1')
  })
  test('sem header → desconhecido', () => {
    expect(ipDaRequisicao(new Headers())).toBe('desconhecido')
  })
})

test('mensagem única após o envio', () => {
  expect(MENSAGEM_PEDIDO_ENVIADO).toBe('Pedido enviado. Você vai receber um e-mail quando o acesso for aprovado.')
})
