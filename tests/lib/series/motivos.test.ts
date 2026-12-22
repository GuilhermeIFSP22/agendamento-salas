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
      horario_invalido: 'horário inválido para esta sessão',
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

describe('ajustes da revisão', () => {
  test('motivo horario_invalido é reconhecido e rotulado', async () => {
    const { parseFalhas, ROTULO_MOTIVO } = await import('@/lib/series/motivos')
    expect(parseFalhas([{ data: '2030-03-12', motivo: 'horario_invalido' }])).toEqual([{ data: '2030-03-12', motivo: 'horario_invalido' }])
    expect(ROTULO_MOTIVO.horario_invalido).toBe('horário inválido para esta sessão')
  })

  test('paramsAlteracao: undefined mantém, null limpa, valor aplica', async () => {
    const { paramsAlteracao } = await import('@/lib/series/motivos')
    expect(paramsAlteracao('r1', { deslocInicioMin: 60, deslocFimMin: 60 })).toEqual({
      p_reserva: 'r1',
      p_sala: null,
      p_titulo: null,
      p_observacoes: null,
      p_cliente: null,
      p_desloc_inicio: '60 minutes',
      p_desloc_fim: '60 minutes',
      p_limpar_observacoes: false,
      p_limpar_cliente: false,
      p_paciente: null,
      p_limpar_paciente: false,
    })
    expect(paramsAlteracao('r1', { paciente: 'Ana', deslocInicioMin: 0, deslocFimMin: 0 })).toMatchObject({ p_paciente: 'Ana', p_limpar_paciente: false })
    expect(paramsAlteracao('r1', { paciente: null, deslocInicioMin: 0, deslocFimMin: 0 })).toMatchObject({ p_paciente: null, p_limpar_paciente: true })
    expect(paramsAlteracao('r1', { observacoes: null, cliente_id: null, deslocInicioMin: 0, deslocFimMin: 0 })).toMatchObject({
      p_limpar_observacoes: true,
      p_limpar_cliente: true,
    })
    expect(paramsAlteracao('r1', { sala_id: 's2', titulo: 'T', observacoes: 'x', cliente_id: 'c1', deslocInicioMin: 0, deslocFimMin: 0 })).toMatchObject({
      p_sala: 's2',
      p_titulo: 'T',
      p_observacoes: 'x',
      p_cliente: 'c1',
      p_limpar_observacoes: false,
      p_limpar_cliente: false,
    })
  })
})
