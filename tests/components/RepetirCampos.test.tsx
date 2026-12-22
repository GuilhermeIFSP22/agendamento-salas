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

describe('RepetirCampos — todas as opções', () => {
  test('mostra as 7 opções do Repetir e não tem "Todo dia de semana"', () => {
    render(<Controlado />)
    const opcoes = Array.from((screen.getByLabelText('Repetir') as HTMLSelectElement).options).map((o) => o.text)
    expect(opcoes).toEqual(['Não repetir', 'Todos os dias', 'Toda semana', 'A cada 2 semanas', 'Todo mês', 'Todos os anos', 'Personalizado'])
  })

  test('todos os dias considera só os dias de funcionamento', () => {
    function ComHorario() {
      const [valor, setValor] = useState<RepetirValor>(REPETIR_VAZIO)
      return (
        <RepetirCampos
          dataInicio="2030-03-05"
          horaInicio="10:00"
          horaFim="11:00"
          valor={valor}
          onChange={setValor}
          horarios={[{ id: 'h', vigente_desde: '2020-01-01', horarios: { '1': ['08:00', '18:00'], '2': ['08:00', '18:00'], '3': ['08:00', '18:00'], '4': ['08:00', '18:00'], '5': ['08:00', '18:00'] } }]}
        />
      )
    }
    render(<ComHorario />)
    fireEvent.change(screen.getByLabelText('Repetir'), { target: { value: 'diaria' } })
    fireEvent.change(screen.getByLabelText('Número de sessões'), { target: { value: '5' } })
    expect(screen.getByText(/5 sessões · todos os dias de funcionamento, 10:00–11:00 · de 05\/03 a 11\/03/)).toBeInTheDocument()
  })

  test('personalizado: a cada N semanas exige escolher dias', () => {
    render(<Controlado />)
    fireEvent.change(screen.getByLabelText('Repetir'), { target: { value: 'personalizada' } })
    fireEvent.change(screen.getByLabelText('Unidade da repetição'), { target: { value: 'semana' } })
    expect(screen.getByText('Escolha ao menos um dia da semana.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'segunda' }))
    fireEvent.click(screen.getByRole('button', { name: 'quarta' }))
    expect(screen.getByText(/toda semana, segundas e quartas/)).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Repetir a cada'), { target: { value: '3' } })
    expect(screen.getByText(/a cada 3 semanas, segundas e quartas/)).toBeInTheDocument()
  })
})
