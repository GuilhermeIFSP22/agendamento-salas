// @vitest-environment jsdom
import { afterEach, expect, test } from 'vitest'
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { FalhasSerieLista } from '@/components/agenda/FalhasSerieLista'

afterEach(cleanup)

test('lista cada data pulada com o motivo em português', () => {
  render(
    <FalhasSerieLista
      falhas={[
        { data: '2030-03-12', motivo: 'ocupado' },
        { data: '2030-03-19', motivo: 'fechado' },
      ]}
    />,
  )
  expect(screen.getByText('terça, 12/03/2030')).toBeInTheDocument()
  expect(screen.getByText('horário ocupado')).toBeInTheDocument()
  expect(screen.getByText('unidade fechada')).toBeInTheDocument()
})
