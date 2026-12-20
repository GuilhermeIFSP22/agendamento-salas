import { describe, expect, test } from 'vitest'
import { parseReservasAfetadas } from '@/lib/admin/afetadas'

describe('parseReservasAfetadas', () => {
  test('extrai os ids do detail', () => {
    expect(parseReservasAfetadas({ message: 'RESERVAS_FUTURAS_AFETADAS', details: '["a","b"]' })).toEqual(['a', 'b'])
  })
  test('outra mensagem retorna null', () => {
    expect(parseReservasAfetadas({ message: 'FORA_DO_HORARIO', details: '["a"]' })).toBeNull()
  })
  test('detail malformado retorna lista vazia', () => {
    expect(parseReservasAfetadas({ message: 'RESERVAS_FUTURAS_AFETADAS', details: 'xx' })).toEqual([])
  })
  test('null retorna null', () => {
    expect(parseReservasAfetadas(null)).toBeNull()
  })
})
