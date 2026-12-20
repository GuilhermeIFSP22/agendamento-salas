import { describe, expect, test } from 'vitest'
import { alternarSala, atalhoData, diasDoMes } from '@/lib/agenda-filtros'

const hoje = new Date(2026, 11, 16, 10, 0) // quarta 16/12/2026
const d = (x: Date) => `${x.getFullYear()}-${x.getMonth() + 1}-${x.getDate()}`

describe('diasDoMes', () => {
  test('grade começa na segunda e cobre semanas completas', () => {
    const dias = diasDoMes(new Date(2026, 11, 1)) // dezembro/2026: dia 1 é terça
    expect(d(dias[0])).toBe('2026-11-30')
    expect(dias.length % 7).toBe(0)
    expect(d(dias[dias.length - 1])).toBe('2027-1-3')
  })
})

describe('atalhoData', () => {
  test('hoje e amanhã abrem a visão dia', () => {
    expect(atalhoData('hoje', hoje)).toMatchObject({ view: 'day' })
    expect(d(atalhoData('amanha', hoje).date)).toBe('2026-12-17')
  })
  test('esta semana e próxima semana abrem a visão semana', () => {
    expect(atalhoData('semana', hoje)).toMatchObject({ view: 'week' })
    const prox = atalhoData('proxima-semana', hoje)
    expect([prox.view, d(prox.date)]).toEqual(['week', '2026-12-21'])
  })
  test('este mês abre a visão mês', () => {
    expect(atalhoData('mes', hoje)).toMatchObject({ view: 'month' })
  })
})

describe('alternarSala', () => {
  test('marca e desmarca preservando a ordem das salas', () => {
    const todas = ['s1', 's2', 's3']
    expect(alternarSala(['s1'], todas, 's3')).toEqual(['s1', 's3'])
    expect(alternarSala(['s1', 's3'], todas, 's1')).toEqual(['s3'])
    expect(alternarSala(['s3'], todas, 's2')).toEqual(['s2', 's3'])
  })
})

describe('salasVisiveis', () => {
  test('nenhuma marcada mostra todas; marcadas mostram só elas', async () => {
    const { salasVisiveis } = await import('@/lib/agenda-filtros')
    const todas = ['s1', 's2', 's3']
    expect(salasVisiveis([], todas)).toEqual(todas)
    expect(salasVisiveis(['s3', 's1'], todas)).toEqual(['s1', 's3'])
  })
})
