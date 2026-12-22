// @vitest-environment jsdom
import { afterEach, describe, expect, test, vi } from 'vitest'
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { EscopoSerieDialog } from '@/components/agenda/EscopoSerieDialog'

afterEach(cleanup)

function abrir(acao: 'editar' | 'cancelar') {
  const onEscolher = vi.fn()
  const onVoltar = vi.fn()
  render(<EscopoSerieDialog aberto acao={acao} onEscolher={onEscolher} onVoltar={onVoltar} />)
  return { onEscolher, onVoltar }
}

describe('EscopoSerieDialog', () => {
  test('editar: título e escolha "esta e as próximas"', async () => {
    const { onEscolher } = abrir('editar')
    expect(await screen.findByText('Alterar sessão de uma série')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Esta e as próximas' }))
    expect(onEscolher).toHaveBeenCalledWith('proximas')
  })

  test('cancelar: escolha "só esta sessão"', async () => {
    const { onEscolher } = abrir('cancelar')
    expect(await screen.findByText('Cancelar sessão de uma série')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Só esta sessão' }))
    expect(onEscolher).toHaveBeenCalledWith('so-esta')
  })

  test('voltar chama onVoltar sem escolher', async () => {
    const { onEscolher, onVoltar } = abrir('editar')
    fireEvent.click(await screen.findByRole('button', { name: 'Voltar' }))
    expect(onVoltar).toHaveBeenCalled()
    expect(onEscolher).not.toHaveBeenCalled()
  })
})
