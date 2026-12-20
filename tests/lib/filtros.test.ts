import { describe, expect, test } from 'vitest'
import { selecionarSala } from '@/lib/filtros'

const todas = ['s1', 's2', 's3']

describe('selecionarSala', () => {
  test('clicar numa sala mostra só ela', () => {
    expect(selecionarSala(todas, todas, 's2')).toEqual(['s2'])
  })

  test('clicar em outra sala troca o filtro para ela', () => {
    expect(selecionarSala(['s2'], todas, 's3')).toEqual(['s3'])
  })

  test('clicar de novo na sala filtrada volta a mostrar todas', () => {
    expect(selecionarSala(['s2'], todas, 's2')).toEqual(todas)
  })
})
