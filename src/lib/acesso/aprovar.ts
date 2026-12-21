type Resultado = { ok: true } | { ok: false; error: string }

/**
 * Aprovação em dois sistemas (Auth e banco) sem transação comum: convida, vincula e,
 * se o vínculo falhar, remove o usuário recém-convidado para o pedido poder ser refeito.
 */
export async function aprovarComCompensacao(deps: {
  convidar: () => Promise<{ ok: true; userId: string } | { ok: false; error: string }>
  vincular: (userId: string) => Promise<Resultado>
  remover: (userId: string) => Promise<void>
}): Promise<Resultado> {
  const convite = await deps.convidar()
  if (!convite.ok) return { ok: false, error: convite.error }
  const vinculo = await deps.vincular(convite.userId)
  if (!vinculo.ok) {
    await deps.remover(convite.userId)
    return { ok: false, error: vinculo.error }
  }
  return { ok: true }
}
