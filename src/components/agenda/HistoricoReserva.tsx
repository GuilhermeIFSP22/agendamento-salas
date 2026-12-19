'use client'

import { useEffect, useState } from 'react'
import { format } from 'date-fns'
import { createBrowserClient } from '@/lib/supabase/client'
import { descreverAlteracao } from '@/lib/reservas/historico'
import { toSaoPauloDate } from '@/lib/reservas/calendar'
import type { HistoricoEntrada, Sala } from '@/lib/types/domain'

const ROTULO = { criada: 'criou', alterada: 'alterou', cancelada: 'cancelou' } as const

/** Histórico de alterações de uma reserva (somente admin: RLS bloqueia os demais). */
export function HistoricoReserva({ reservaId, salas }: { reservaId: string; salas: Sala[] }) {
  const [itens, setItens] = useState<(HistoricoEntrada & { autor: string })[] | null>(null)

  useEffect(() => {
    const supabase = createBrowserClient()
    let vivo = true
    ;(async () => {
      const { data } = await supabase
        .from('reservas_historico')
        .select('id, reserva_id, acao, dados_antes, dados_depois, alterado_por, alterado_em')
        .eq('reserva_id', reservaId)
        .order('id')
      const linhas = (data ?? []) as HistoricoEntrada[]
      const ids = [...new Set(linhas.map((l) => l.alterado_por).filter(Boolean))] as string[]
      const { data: perfis } = ids.length
        ? await supabase.from('profiles').select('id, nome, email').in('id', ids)
        : { data: [] }
      const nome = (id: string | null) => {
        const p = perfis?.find((x) => x.id === id)
        return p ? p.nome || p.email || 'Usuário' : 'Sistema'
      }
      if (vivo) setItens(linhas.map((l) => ({ ...l, autor: nome(l.alterado_por) })))
    })()
    return () => {
      vivo = false
    }
  }, [reservaId])

  if (!itens) return <p className="text-sm text-muted-foreground">Carregando histórico…</p>
  if (itens.length === 0) return <p className="text-sm text-muted-foreground">Sem histórico.</p>

  return (
    <ol className="grid gap-2 text-sm">
      {itens.map((h) => {
        const mudancas = h.acao === 'alterada' && h.dados_antes && h.dados_depois ? descreverAlteracao(h.dados_antes, h.dados_depois, salas) : []
        return (
          <li key={h.id} className="border-l-2 pl-3">
            <span className="text-muted-foreground">{format(toSaoPauloDate(h.alterado_em), 'dd/MM/yyyy HH:mm')}</span>{' '}
            <strong>{h.autor}</strong> {ROTULO[h.acao]} a reserva
            {mudancas.length > 0 && (
              <ul className="mt-1 list-disc pl-5 text-muted-foreground">
                {mudancas.map((m) => (
                  <li key={m}>{m}</li>
                ))}
              </ul>
            )}
          </li>
        )
      })}
    </ol>
  )
}
