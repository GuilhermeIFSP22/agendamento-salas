import { describe, expect, test } from 'vitest'
import { aprovarComCompensacao } from '@/lib/acesso/aprovar'

function deps(o: { convite?: 'ok' | 'falha'; vinculo?: 'ok' | 'falha' } = {}) {
  const chamadas: string[] = []
  return {
    chamadas,
    d: {
      convidar: async () => {
        chamadas.push('convidar')
        return o.convite === 'falha' ? ({ ok: false, error: 'limite de e-mail' } as const) : ({ ok: true, userId: 'u1' } as const)
      },
      vincular: async (userId: string) => {
        chamadas.push(`vincular:${userId}`)
        return o.vinculo === 'falha' ? ({ ok: false, error: 'Selecione ao menos uma sala.' } as const) : ({ ok: true } as const)
      },
      remover: async (userId: string) => {
        chamadas.push(`remover:${userId}`)
      },
    },
  }
}

describe('aprovarComCompensacao', () => {
  test('sucesso não chama remover', async () => {
    const { d, chamadas } = deps()
    expect(await aprovarComCompensacao(d)).toEqual({ ok: true })
    expect(chamadas).toEqual(['convidar', 'vincular:u1'])
  })

  test('falha no convite não chama vincular nem remover', async () => {
    const { d, chamadas } = deps({ convite: 'falha' })
    expect(await aprovarComCompensacao(d)).toEqual({ ok: false, error: 'limite de e-mail' })
    expect(chamadas).toEqual(['convidar'])
  })

  test('falha no vínculo remove o usuário convidado e devolve o erro do vínculo', async () => {
    const { d, chamadas } = deps({ vinculo: 'falha' })
    expect(await aprovarComCompensacao(d)).toEqual({ ok: false, error: 'Selecione ao menos uma sala.' })
    expect(chamadas).toEqual(['convidar', 'vincular:u1', 'remover:u1'])
  })
})
