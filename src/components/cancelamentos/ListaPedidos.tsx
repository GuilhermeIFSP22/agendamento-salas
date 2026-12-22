'use client'

import { useEffect, useMemo, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { format } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { ConfirmarComMotivo } from './ConfirmarComMotivo'
import { decidirCancelamento, desistirCancelamento } from '@/app/(app)/cancelamentos/actions'
import { ROTULO_PERFIL } from '@/lib/auth/access'
import { ordenarPedidos, ROTULO_STATUS, statusEfetivo, type PedidoComReserva, type StatusEfetivo } from '@/lib/cancelamentos/regras'
import { toSaoPauloDate } from '@/lib/reservas/calendar'
import { topicoUnico } from '@/lib/realtime'
import { createBrowserClient } from '@/lib/supabase/client'
import type { ActionResult, Role, Sala } from '@/lib/types/domain'

const COR_STATUS: Record<StatusEfetivo, string> = {
  pendente: 'border-amber-400 bg-amber-50 text-amber-900',
  aceito: 'border-green-500 bg-green-50 text-green-900',
  recusado: 'border-red-400 bg-red-50 text-red-900',
  desistido: 'border-slate-300 bg-slate-50 text-slate-700',
  expirado: 'border-slate-300 bg-slate-50 text-slate-700',
}

const quando = (iso: string) => format(toSaoPauloDate(iso), "dd/MM 'às' HH:mm")
const perfil = (r: Role | null) => (r ? ROTULO_PERFIL[r] : 'equipe')

export type SalaResumo = Pick<Sala, 'id' | 'nome' | 'cor' | 'categoria'>

export function ListaPedidos(props: {
  pedidos: PedidoComReserva[]
  salas: SalaResumo[]
  clientes: { id: string; nome: string }[]
  role: Role
}) {
  const router = useRouter()
  const supabase = useMemo(() => createBrowserClient(), [])
  const [pending, startTransition] = useTransition()
  const profissional = props.role === 'profissional'
  const agora = new Date()
  const pedidos = ordenarPedidos(props.pedidos, agora)
  const pendentes = pedidos.filter((p) => statusEfetivo(p.status, p.reserva.inicio, agora) === 'pendente')
  const historico = pedidos.filter((p) => !pendentes.includes(p))

  // Decisões e novos pedidos aparecem sem recarregar a página.
  useEffect(() => {
    const canal = supabase
      .channel(topicoUnico('lista-cancelamentos'))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'cancelamentos_solicitados' }, () => router.refresh())
      .subscribe()
    return () => {
      supabase.removeChannel(canal)
    }
  }, [supabase, router])

  function executar(acao: () => Promise<ActionResult<unknown>>, sucesso: string) {
    startTransition(async () => {
      const res = await acao()
      if (!res.ok) return void toast.error(res.error)
      toast.success(sucesso)
      router.refresh()
    })
  }

  function item(p: PedidoComReserva) {
    const status = statusEfetivo(p.status, p.reserva.inicio, agora)
    const sala = props.salas.find((s) => s.id === p.reserva.sala_id)
    const cliente = props.clientes.find((c) => c.id === p.cliente_id)
    const ini = toSaoPauloDate(p.reserva.inicio)
    const detalhe = (() => {
      switch (status) {
        case 'pendente':
          return 'Aguardando aprovação'
        case 'aceito':
          return `Aceito por ${perfil(p.decidido_por_perfil)}${p.decidido_em ? ` em ${quando(p.decidido_em)}` : ''} · horário liberado`
        case 'recusado':
          return `Recusado por ${perfil(p.decidido_por_perfil)}${p.decidido_em ? ` em ${quando(p.decidido_em)}` : ''} · a reserva continua valendo`
        case 'desistido':
          return `${profissional ? 'Você desistiu' : 'O profissional desistiu'}${p.decidido_em ? ` em ${quando(p.decidido_em)}` : ''} · a reserva continua valendo`
        case 'expirado':
          return 'A reserva começou sem decisão e continuou valendo'
      }
    })()
    return (
      <li key={p.id} className="grid gap-2 py-3 first:pt-0 last:pb-0">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="grid min-w-0 gap-0.5">
            <span className="flex items-start gap-2 font-medium">
              <span className="mt-1.5 size-2.5 shrink-0 rounded-full" style={{ background: sala?.cor ?? '#64748b' }} aria-hidden />
              <span className="min-w-0">
                {sala?.nome ?? 'Sala'} · <span className="capitalize">{format(ini, 'EEE dd/MM', { locale: ptBR })}</span> ·{' '}
                <span className="whitespace-nowrap">{format(ini, 'HH:mm')}–{format(toSaoPauloDate(p.reserva.fim), 'HH:mm')}</span>
              </span>
            </span>
            <span className="break-words text-sm text-muted-foreground">
              {!profissional && <>{cliente?.nome ?? 'Cliente'} · </>}
              {p.reserva.titulo} · pedido em {quando(p.created_at)}
            </span>
          </div>
          <Badge variant="outline" className={COR_STATUS[status]}>
            {ROTULO_STATUS[status]}
          </Badge>
        </div>
        {p.motivo && <p className="text-sm">Motivo: “{p.motivo}”</p>}
        <p className="text-sm text-muted-foreground">{detalhe}</p>
        {status === 'recusado' && p.motivo_recusa && <p className="text-sm">Motivo da recusa: “{p.motivo_recusa}”</p>}
        {status === 'pendente' && (
          <div className="flex flex-wrap gap-2 [&>*]:max-md:h-9 [&>*]:max-md:flex-1">
            {profissional ? (
              <Button
                variant="outline"
                size="sm"
                disabled={pending}
                onClick={() => executar(() => desistirCancelamento(p.id), 'Pedido de cancelamento retirado')}
              >
                Desistir do cancelamento
              </Button>
            ) : (
              <>
                <Button
                  variant="destructive"
                  size="sm"
                  disabled={pending}
                  onClick={() => {
                    if (window.confirm('Aceitar o cancelamento? A reserva será cancelada e o horário liberado.'))
                      executar(() => decidirCancelamento(p.id, true), 'Cancelamento aceito')
                  }}
                >
                  Aceitar
                </Button>
                <ConfirmarComMotivo
                  gatilho="Recusar"
                  variante="outline"
                  tamanho="sm"
                  titulo="Recusar o cancelamento?"
                  descricao="A reserva continua valendo. O profissional verá a decisão na aba Cancelamentos."
                  rotuloMotivo="Motivo da recusa (obrigatório, o profissional verá)"
                  obrigatorio
                  confirmar="Recusar"
                  disabled={pending}
                  onConfirmar={(motivo) => executar(() => decidirCancelamento(p.id, false, motivo || null), 'Cancelamento recusado')}
                />
              </>
            )}
          </div>
        )}
      </li>
    )
  }

  return (
    <div className="grid gap-4">
      <Card>
        <CardContent className="grid gap-2">
          <h2 className="font-medium">Aguardando decisão</h2>
          {pendentes.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nenhum pedido aguardando decisão.</p>
          ) : (
            <ul className="divide-y">
              {pendentes.map(item)}
            </ul>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardContent className="grid gap-2">
          <h2 className="font-medium">Histórico</h2>
          {historico.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nenhum pedido encerrado ainda.</p>
          ) : (
            <ul className="divide-y">
              {historico.map(item)}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
