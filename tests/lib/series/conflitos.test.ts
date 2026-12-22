import { describe, expect, test } from 'vitest'
import { conflitosDaSerie, horarioAlternativo } from '@/lib/series/conflitos'
import { ajusteSerieSchema } from '@/lib/series/schema'

const ocupado = (sala_id: string, data: string, ini: string, fim: string) => ({
  sala_id,
  inicio: `${data}T${ini}:00-03:00`,
  fim: `${data}T${fim}:00-03:00`,
})

describe('conflitosDaSerie', () => {
  const base = { salaId: 'A', horaInicio: '10:00', horaFim: '11:00', salas: ['A', 'B', 'C'] }

  test('só as datas com o horário ocupado na sala escolhida', () => {
    const r = conflitosDaSerie({
      ...base,
      datas: ['2030-03-05', '2030-03-12', '2030-03-19'],
      ocupados: [ocupado('A', '2030-03-12', '10:30', '11:30'), ocupado('B', '2030-03-19', '10:00', '11:00')],
    })
    expect(r.map((c) => c.data)).toEqual(['2030-03-12'])
    expect(r[0].ocupadosSala).toEqual([{ inicio: 630, fim: 690 }])
  })

  test('lista as outras salas livres no mesmo horário', () => {
    const r = conflitosDaSerie({
      ...base,
      datas: ['2030-03-12'],
      ocupados: [ocupado('A', '2030-03-12', '10:00', '11:00'), ocupado('B', '2030-03-12', '09:00', '10:30')],
    })
    expect(r[0].salasLivres).toEqual(['C'])
  })

  test('reserva encostada (termina no início) não é conflito', () => {
    const r = conflitosDaSerie({ ...base, datas: ['2030-03-12'], ocupados: [ocupado('A', '2030-03-12', '09:00', '10:00')] })
    expect(r).toEqual([])
  })
})

describe('horarioAlternativo', () => {
  const disp = { faixa: ['08:00', '18:00'] as [string, string], granularidade: 30, ocupados: [{ inicio: 600, fim: 660 }] }

  test('mesma duração, o mais perto possível do original', () => {
    // 09:30 não cabe 1h (esbarra às 10:00); 09:00 e 11:00 empatam — vale o mais cedo.
    expect(horarioAlternativo(disp, '10:00', '11:00')).toEqual({ inicio: '09:00', fim: '10:00' })
    expect(horarioAlternativo({ ...disp, faixa: ['09:30', '18:00'] }, '10:00', '11:00')).toEqual({ inicio: '11:00', fim: '12:00' })
  })

  test('sem espaço livre no dia → null', () => {
    expect(horarioAlternativo({ ...disp, ocupados: [{ inicio: 480, fim: 1080 }] }, '10:00', '11:00')).toBeNull()
  })
})

describe('ajusteSerieSchema', () => {
  test('aceita só sala ou só horário completo', () => {
    expect(ajusteSerieSchema.safeParse({ data: '2030-03-12', sala_id: '6f1c1f2e-1b1a-4c3d-9e8f-0a1b2c3d4e5f' }).success).toBe(true)
    expect(ajusteSerieSchema.safeParse({ data: '2030-03-12', hora_inicio: '11:00', hora_fim: '12:00' }).success).toBe(true)
    expect(ajusteSerieSchema.safeParse({ data: '2030-03-12', hora_inicio: '11:00' }).success).toBe(false)
    expect(ajusteSerieSchema.safeParse({ data: '2030-03-12', hora_inicio: '12:00', hora_fim: '11:00' }).success).toBe(false)
  })
})
