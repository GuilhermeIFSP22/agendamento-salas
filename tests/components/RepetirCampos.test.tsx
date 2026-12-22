// @vitest-environment jsdom
import { afterEach, describe, expect, test } from 'vitest'
import '@testing-library/jest-dom/vitest'
import { useState } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { RepetirCampos, REPETIR_VAZIO, type RepetirValor } from '@/components/agenda/RepetirCampos'

afterEach(cleanup)

function Controlado() {
  const [valor, setValor] = useState<RepetirValor>(REPETIR_VAZIO)
  return <RepetirCampos dataInicio="2030-03-05" horaInicio="10:00" horaFim="11:00" valor={valor} onChange={setValor} />
}

describe('RepetirCampos', () => {
  test('começa sem repetição e sem prévia', () => {
    render(<Controlado />)
    expect(screen.getByLabelText('Repetir')).toHaveValue('')
    expect(screen.queryByText(/sessões/)).not.toBeInTheDocument()
  })

  test('toda semana aplica o padrão de 12 sessões e mostra a prévia', () => {
    render(<Controlado />)
    fireEvent.change(screen.getByLabelText('Repetir'), { target: { value: 'semanal' } })
    expect(screen.getByLabelText('Número de sessões')).toHaveValue(12)
    expect(screen.getByText(/12 sessões · terças, 10:00–11:00/)).toBeInTheDocument()
  })

  test('terminar em uma data recalcula a prévia', () => {
    render(<Controlado />)
    fireEvent.change(screen.getByLabelText('Repetir'), { target: { value: 'semanal' } })
    fireEvent.click(screen.getByLabelText('Termina em uma data'))
    fireEvent.change(screen.getByLabelText('Data final'), { target: { value: '2030-03-26' } })
    expect(screen.getByText(/4 sessões · terças/)).toBeInTheDocument()
  })

  test('a cada 2 semanas usa o padrão de 6 sessões', () => {
    render(<Controlado />)
    fireEvent.change(screen.getByLabelText('Repetir'), { target: { value: 'quinzenal' } })
    expect(screen.getByLabelText('Número de sessões')).toHaveValue(6)
  })
})
