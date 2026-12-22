import { describe, expect, test } from 'vitest'
import {
  parseFalhas,
  parsePuladas,
  parseResultadoAlteracao,
  parseResultadoCancelamento,
  parseResultadoSerie,
  ROTULO_MOTIVO,
  resumoTexto,
} from '@/lib/series/motivos'

describe('parseResultadoSerie', () => {
  test('JSON do banco → camelCase', () => {
    expect(
      parseResultadoSerie({
        serie_id: 's1',
        criadas: [
          { data: '2030-03-05', reserva_id: 'r1' },
          { data: '2030-03-26', reserva_id: 'r4' },
        ],
        puladas: [
          { data: '2030-03-12', motivo: 'ocupado' },
          { data: '2030-03-19', motivo: 'fechado' },
        ],
      }),
    ).toEqual({
      serieId: 's1',
      criadas: [
        { data: '2030-03-05', reservaId: 'r1' },
        { data: '2030-03-26', reservaId: 'r4' },
      ],
      puladas: [
        { data: '2030-03-12', motivo: 'ocupado' },
        { data: '2030-03-19', motivo: 'fechado' },
      ],
    })
  })

  test('formato inesperado → null', () => {
    expect(parseResultadoSerie(null)).toBeNull()
    expect(parseResultadoSerie({ criadas: [] })).toBeNull()
  })
})

describe('parsePuladas', () => {
  test('details com JSON das puladas', () => {
    expect(parsePuladas('[{"data":"2030-03-05","motivo":"passado"}]')).toEqual([
      { data: '2030-03-05', motivo: 'passado' },
    ])
  })

  test('details malformado ou ausente → []', () => {
    expect(parsePuladas('não é json')).toEqual([])
    expect(parsePuladas('{"x":1}')).toEqual([])
    expect(parsePuladas(undefined)).toEqual([])
  })
})

describe('parseResultadoCancelamento / parseResultadoAlteracao', () => {
  test('cancelamento → camelCase', () => {
    expect(
      parseResultadoCancelamento({ canceladas: 3, pedidos_criados: 1, falhas: [{ data: '2030-03-05', motivo: 'pedido_pendente' }] }),
    ).toEqual({ canceladas: 3, pedidosCriados: 1, falhas: [{ data: '2030-03-05', motivo: 'pedido_pendente' }] })
  })

  test('alteração', () => {
    expect(parseResultadoAlteracao({ alteradas: 3, falhas: [{ data: '2030-03-19', motivo: 'ocupado' }] })).toEqual({
      alteradas: 3,
      falhas: [{ data: '2030-03-19', motivo: 'ocupado' }],
    })
  })

  test('formato inesperado → null', () => {
    expect(parseResultadoCancelamento({ canceladas: 'x' })).toBeNull()
    expect(parseResultadoAlteracao(undefined)).toBeNull()
  })

  test('parseFalhas ignora itens sem data ou com motivo desconhecido', () => {
    expect(parseFalhas([{ data: '2030-03-05', motivo: 'ocupado' }, { motivo: 'ocupado' }, { data: '2030-03-12', motivo: 'xpto' }])).toEqual([
      { data: '2030-03-05', motivo: 'ocupado' },
    ])
  })
})

describe('ROTULO_MOTIVO', () => {
  test('rótulos em pt-BR', () => {
    expect(ROTULO_MOTIVO).toEqual({
      ocupado: 'horário ocupado',
      fechado: 'unidade fechada',
      fora_do_horario: 'fora do horário de funcionamento',
      sala_inativa: 'sala inativa',
      passado: 'data no passado',
      dia_inexistente: 'dia inexistente no mês',
      pedido_pendente: 'há pedido de cancelamento pendente',
    })
  })
})

describe('resumoTexto', () => {
  test('X de Y sessões criadas', () => {
    expect(resumoTexto(10, 12)).toBe('10 de 12 sessões criadas')
  })

  test('singular', () => {
    expect(resumoTexto(1, 1)).toBe('1 de 1 sessão criada')
  })
})
