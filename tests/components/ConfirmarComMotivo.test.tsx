// @vitest-environment jsdom
import { afterEach, describe, expect, test, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { ConfirmarComMotivo } from '@/components/cancelamentos/ConfirmarComMotivo'

afterEach(cleanup)

function abrir(obrigatorio: boolean, onConfirmar = vi.fn()) {
  render(
    <ConfirmarComMotivo
      gatilho="Recusar"
      titulo="Recusar o cancelamento?"
      descricao="A reserva continua valendo."
      rotuloMotivo="Motivo da recusa"
      confirmar="Confirmar recusa"
      disabled={false}
      obrigatorio={obrigatorio}
      onConfirmar={onConfirmar}
    />,
  )
  fireEvent.click(screen.getByRole('button', { name: 'Recusar' }))
  return onConfirmar
}

describe('ConfirmarComMotivo', () => {
  test('obrigatório: confirmar fica bloqueado até preencher o motivo', async () => {
    const onConfirmar = abrir(true)
    const confirmar = await screen.findByRole('button', { name: 'Confirmar recusa' })
    expect(confirmar).toBeDisabled()

    fireEvent.change(screen.getByLabelText('Motivo da recusa'), { target: { value: '   ' } })
    expect(confirmar).toBeDisabled()

    fireEvent.change(screen.getByLabelText('Motivo da recusa'), { target: { value: '  Aviso muito em cima  ' } })
    expect(confirmar).toBeEnabled()
    fireEvent.click(confirmar)
    expect(onConfirmar).toHaveBeenCalledWith('Aviso muito em cima')
  })

  test('opcional: confirma mesmo sem motivo', async () => {
    const onConfirmar = abrir(false)
    const confirmar = await screen.findByRole('button', { name: 'Confirmar recusa' })
    expect(confirmar).toBeEnabled()
    fireEvent.click(confirmar)
    expect(onConfirmar).toHaveBeenCalledWith('')
  })
})

describe('ConfirmarComMotivo controlado (sem gatilho)', () => {
  function controlado(onAberto = vi.fn(), onConfirmar = vi.fn()) {
    render(
      <ConfirmarComMotivo
        aberto
        onAbertoChange={onAberto}
        titulo="Solicitar o cancelamento?"
        descricao="Precisa de aprovação."
        rotuloMotivo="Motivo (opcional)"
        confirmar="Enviar pedido"
        disabled={false}
        onConfirmar={onConfirmar}
      />,
    )
    return { onAberto, onConfirmar }
  }

  test('abre sem botão gatilho quando aberto=true', async () => {
    controlado()
    expect(await screen.findByText('Solicitar o cancelamento?')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Recusar' })).not.toBeInTheDocument()
  })

  test('Voltar avisa que fechou sem confirmar', async () => {
    const { onAberto, onConfirmar } = controlado()
    fireEvent.click(await screen.findByRole('button', { name: 'Voltar' }))
    expect(onAberto).toHaveBeenCalledWith(false)
    expect(onConfirmar).not.toHaveBeenCalled()
  })

  test('confirmar envia o motivo', async () => {
    const { onConfirmar } = controlado()
    fireEvent.change(await screen.findByLabelText('Motivo (opcional)'), { target: { value: ' viagem ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Enviar pedido' }))
    expect(onConfirmar).toHaveBeenCalledWith('viagem')
  })
})
