'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { BellIcon } from 'lucide-react'
import { contarNaoVistos, contarPendentes, PEDIDO_CAMPOS, type PedidoComReserva } from '@/lib/cancelamentos/regras'
import { topicoUnico } from '@/lib/realtime'
import { createBrowserClient } from '@/lib/supabase/client'
import type { Role } from '@/lib/types/domain'

/** Recarga periódica: pedidos expiram quando a reserva começa, sem evento no banco. */
const RECARGA_MS = 60_000

/**
 * Sino de cancelamentos.
 * Admin e secretária: pedidos aguardando decisão. Profissional: decisões ainda não vistas.
 */
export function SinoCancelamentos({ role }: { role: Role }) {
  const supabase = useMemo(() => createBrowserClient(), [])
  const pathname = usePathname()
  const [pedidos, setPedidos] = useState<PedidoComReserva[]>([])
  const [agora, setAgora] = useState(() => new Date())
  const profissional = role === 'profissional'

  useEffect(() => {
    let vivo = true
    const carregar = () => {
      const base = supabase.from('cancelamentos_solicitados').select(`${PEDIDO_CAMPOS}, reserva:reservas(inicio, fim, sala_id, titulo)`)
      const consulta = profissional ? base.eq('visto_pelo_solicitante', false) : base.eq('status', 'pendente')
      consulta.then(({ data, error }) => {
        if (!vivo || error) return
        setPedidos(((data ?? []) as unknown as PedidoComReserva[]).filter((p) => p.reserva))
        setAgora(new Date())
      })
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
  }, [supabase, profissional, pathname])

  const n = profissional ? contarNaoVistos(pedidos, agora) : contarPendentes(pedidos, agora)
  const rotulo = profissional
    ? n > 0
      ? `${n} ${n === 1 ? 'novidade' : 'novidades'} nos seus cancelamentos`
      : 'Cancelamentos'
    : n > 0
      ? `${n} ${n === 1 ? 'pedido' : 'pedidos'} de cancelamento aguardando decisão`
      : 'Nenhum pedido de cancelamento aguardando'

  return (
    <Link
      href="/cancelamentos"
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
    </Link>
  )
}
