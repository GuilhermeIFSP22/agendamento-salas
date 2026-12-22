import { describe, expect, test } from 'vitest'
import { mapDbError } from '@/lib/reservas/errors'

describe('mapDbError', () => {
  test.each([
    [{ code: '23P01', message: 'conflicting key value violates exclusion constraint' }, 'Já existe uma reserva nessa sala nesse horário.'],
    [{ code: 'P0001', message: 'FORA_DO_HORARIO' }, 'Fora do horário de funcionamento.'],
    [{ code: 'P0001', message: 'DIA_FECHADO' }, 'A unidade está fechada nesse dia.'],
    [{ code: 'P0001', message: 'SALA_INATIVA' }, 'Esta sala está inativa.'],
    [{ code: 'P0001', message: 'PASSADO_SOMENTE_ADMIN' }, 'Apenas administradores podem alterar reservas no passado.'],
    [{ code: '42501', message: 'new row violates row-level security policy' }, 'Você não tem permissão para alterar esta reserva.'],
    [{ code: 'P0001', message: 'SOMENTE_ADMIN' }, 'Apenas administradores podem fazer isso.'],
    [{ code: 'P0001', message: 'RESERVAS_FUTURAS_AFETADAS' }, 'Existem reservas futuras afetadas por esta mudança.'],
    [{ code: 'P0001', message: 'HORARIO_INVALIDO' }, 'Horário inválido: a abertura deve ser antes do fechamento.'],
    [{ code: 'P0001', message: 'VIGENCIA_NO_PASSADO' }, 'A vigência não pode começar no passado.'],
    [{ code: 'P0001', message: 'SALAS_OBRIGATORIAS' }, 'Selecione ao menos uma sala.'],
    [{ code: 'P0001', message: 'SOLICITACAO_NAO_ENCONTRADA' }, 'Este pedido não existe mais.'],
    [{ code: 'P0001', message: 'VALOR_EM_VIGOR' }, 'Um valor que já está valendo não pode ser excluído. Cadastre um novo valor a partir de hoje.'],
    [{ code: 'P0001', message: 'VALOR_PASSADO' }, 'Um novo valor deve começar hoje ou depois, para não alterar os meses anteriores.'],
    [{ code: 'P0001', message: 'CANCELAMENTO_REQUER_ACEITE' }, 'Faltam menos de 24h: o cancelamento precisa de aprovação. Use "Solicitar cancelamento".'],
    [{ code: 'P0001', message: 'CANCELAMENTO_PENDENTE' }, 'Há um pedido de cancelamento pendente. Desista do pedido antes de remarcar.'],
    [{ code: 'P0001', message: 'PEDIDO_JA_EXISTE' }, 'Já existe um pedido de cancelamento para esta reserva.'],
    [{ code: 'P0001', message: 'PEDIDO_ENCERRADO' }, 'Este pedido já foi resolvido ou a reserva já começou.'],
    [{ code: 'P0001', message: 'MOTIVO_RECUSA_OBRIGATORIO' }, 'Informe o motivo da recusa.'],
    [{ code: 'P0001', message: 'CANCELAMENTO_DIRETO' }, 'Faltam 24h ou mais: você pode cancelar a reserva direto.'],
    [{ code: 'P0001', message: 'RESERVA_ENCERRADA' }, 'A reserva já começou ou foi cancelada.'],
    [{ code: 'P0001', message: 'SERIE_SEM_SESSOES' }, 'Nenhuma sessão pôde ser criada: todas as datas estão indisponíveis.'],
    [{ code: 'P0001', message: 'NAO_E_SERIE' }, 'Esta reserva não faz parte de uma série.'],
    [{ code: 'P0001', message: 'SERIE_REGRA_INVALIDA' }, 'Regra de repetição inválida.'],
    [{ code: 'XX000', message: 'boom' }, 'Não foi possível salvar. Tente novamente.'],
  ])('%o → %s', (err, msg) => {
    expect(mapDbError(err)).toBe(msg)
  })

  test('null/undefined vira mensagem genérica', () => {
    expect(mapDbError(null)).toBe('Não foi possível salvar. Tente novamente.')
  })
})
