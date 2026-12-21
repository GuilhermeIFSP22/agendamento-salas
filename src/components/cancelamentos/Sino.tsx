'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { BellIcon } from 'lucide-react'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { PEDIDO_CAMPOS } from '@/lib/cancelamentos/regras'
import { itensDoSino, type PedidoDoSino, type SolicitacaoDoSino } from '@/lib/notificacoes/sino'
import { topicoUnico } from '@/lib/realtime'
import { createBrowserClient } from '@/lib/supabase/client'
import type { Role } from '@/lib/types/domain'

/** Recarga periódica: pedidos expiram quando a reserva começa, e pedidos de acesso não têm Realtime. */
const RECARGA_MS = 60_000

/**
 * Sino do cabeçalho. Ao clicar, lista o que falta decidir.
 * Admin: cancelamentos pendentes e pedidos de acesso. Secretária: cancelamentos pendentes.
 * Profissional: decisões sobre os pedidos dele ainda não vistas.
 */
export function SinoAprovacoes({ role }: { role: Role }) {
  const supabase = useMemo(() => createBrowserClient(), [])
  const pathname = usePathname()
  const [pedidos, setPedidos] = useState<PedidoDoSino[]>([])
  const [solicitacoes, setSolicitacoes] = useState<SolicitacaoDoSino[]>([])
  const [agora, setAgora] = useState(() => new Date())
  const [aberto, setAberto] = useState(false)
  const profissional = role === 'profissional'
  const admin = role === 'admin'

  useEffect(() => {
    let vivo = true
    const carregar = () => {
      const base = supabase
        .from('cancelamentos_solicitados')
        .select(`${PEDIDO_CAMPOS}, reserva:reservas(inicio, fim, sala_id, titulo, sala:salas(nome)), cliente:clientes(nome)`)
        .order('created_at', { ascending: false })
      const consulta = profissional ? base.eq('visto_pelo_solicitante', false) : base.eq('status', 'pendente')
      consulta.then(({ data, error }) => {
        if (!vivo || error) return
        setPedidos(((data ?? []) as unknown as PedidoDoSino[]).filter((p) => p.reserva))
        setAgora(new Date())
      })
      if (admin) {
        supabase
          .from('solicitacoes_acesso')
          .select('id, nome, created_at')
          .order('created_at')
          .then(({ data, error }) => {
            if (vivo && !error) setSolicitacoes((data ?? []) as SolicitacaoDoSino[])
          })
      }
    }
    carregar()
    const canal = supabase
      .channel(topicoUnico('sino-cancelamentos'))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'cancelamentos_solicitados' }, carregar)
      .subscribe()
    const timer = setInterval(carregar, RECARGA_MS)
    return () => {
      vivo = false
      clearInterval(timer)
      supabase.removeChannel(canal)
    }
  }, [supabase, profissional, admin, pathname])

  const itens = itensDoSino(role, pedidos, solicitacoes, agora)
  const n = itens.length
  const titulo = profissional ? 'Novidades nos seus cancelamentos' : 'Aguardando aprovação'
  const rotulo = n > 0 ? `${titulo}: ${n}` : titulo

  return (
    <Popover open={aberto} onOpenChange={setAberto}>
      <PopoverTrigger
        aria-label={rotulo}
        title={rotulo}
        className="relative inline-flex size-9 items-center justify-center rounded-md hover:bg-muted"
      >
        <BellIcon className="size-5" />
        {n > 0 && (
          <span className="absolute -right-0.5 -top-0.5 min-w-5 rounded-full bg-red-600 px-1 text-center text-xs font-semibold leading-5 text-white tabular-nums">
            {n > 99 ? '99+' : n}
          </span>
        )}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-96 max-w-[calc(100vw-2rem)] gap-1 p-0">
        <p className="border-b px-3 py-2 font-medium">
          {titulo}
          {n > 0 && <span className="ml-1 text-muted-foreground">({n})</span>}
        </p>
        {n === 0 ? (
          <p className="px-3 py-4 text-muted-foreground">
            {profissional ? 'Nenhuma novidade.' : 'Nada aguardando sua aprovação.'}
          </p>
        ) : (
          <ul className="max-h-96 divide-y overflow-y-auto">
            {itens.map((i) => (
              <li key={i.chave}>
                <Link href={i.href} onClick={() => setAberto(false)} className="grid gap-0.5 px-3 py-2 hover:bg-muted">
                  <span className="text-xs font-medium uppercase tracking-wide text-amber-700">{i.tipo}</span>
                  <span>{i.resumo}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        <div className="flex gap-3 border-t px-3 py-2 text-xs">
          <Link href="/cancelamentos" onClick={() => setAberto(false)} className="font-medium underline underline-offset-2">
            Ver cancelamentos
          </Link>
          {admin && (
            <Link href="/admin/clientes" onClick={() => setAberto(false)} className="font-medium underline underline-offset-2">
              Ver pedidos de acesso
            </Link>
          )}
        </div>
      </PopoverContent>
    </Popover>
  )
}
