'use client'

import { useEffect, useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { format } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ConfirmarComMotivo } from './ConfirmarComMotivo'
import { decidirCancelamento, desistirCancelamento } from '@/app/(app)/cancelamentos/actions'
import { ROTULO_PERFIL } from '@/lib/auth/access'
import {
  agruparPorMes,
  contarHistorico,
  ordenarPedidos,
  ROTULO_STATUS,
  statusEfetivo,
  type PedidoComReserva,
  type StatusEfetivo,
  type StatusHistorico,
} from '@/lib/cancelamentos/regras'
import { cn } from '@/lib/utils'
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

/** Faixa à esquerda do cartão, na cor do status. */
const FAIXA_STATUS: Record<StatusEfetivo, string> = {
  pendente: 'border-l-amber-400',
  aceito: 'border-l-green-500',
  recusado: 'border-l-red-400',
  desistido: 'border-l-slate-300',
  expirado: 'border-l-slate-300',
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
  const [filtro, setFiltro] = useState<'todos' | StatusHistorico>('todos')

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
      <li key={p.id} className={cn('grid gap-3 rounded-xl border border-l-4 bg-card p-4 shadow-sm', FAIXA_STATUS[status])}>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <span className="flex min-w-0 items-start gap-2 font-medium">
            <span className="mt-1.5 size-2.5 shrink-0 rounded-full" style={{ background: sala?.cor ?? '#64748b' }} aria-hidden />
            <span className="min-w-0">
              {sala?.nome ?? 'Sala'} · <span className="inline-block first-letter:uppercase">{format(ini, "EEEE, dd/MM", { locale: ptBR })}</span> ·{' '}
              <span className="whitespace-nowrap">{format(ini, 'HH:mm')}–{format(toSaoPauloDate(p.reserva.fim), 'HH:mm')}</span>
            </span>
          </span>
          <Badge variant="outline" className={COR_STATUS[status]}>
            {ROTULO_STATUS[status]}
          </Badge>
        </div>
        <dl className="grid gap-x-4 gap-y-1.5 text-sm sm:grid-cols-[8.5rem_1fr]">
          <dt className="text-muted-foreground">Reserva</dt>
          <dd className="break-words">{p.reserva.titulo}</dd>
          {!profissional && (
            <>
              <dt className="text-muted-foreground">Cliente</dt>
              <dd>{cliente?.nome ?? 'Cliente'}</dd>
            </>
          )}
          <dt className="text-muted-foreground">Pedido em</dt>
          <dd>{quando(p.created_at)}</dd>
          {p.motivo && (
            <>
              <dt className="text-muted-foreground">Motivo do pedido</dt>
              <dd className="break-words">“{p.motivo}”</dd>
            </>
          )}
          <dt className="text-muted-foreground">{status === 'pendente' ? 'Situação' : 'Decisão'}</dt>
          <dd>{detalhe}</dd>
          {status === 'recusado' && p.motivo_recusa && (
            <>
              <dt className="text-muted-foreground">Motivo da recusa</dt>
              <dd className="break-words font-medium">“{p.motivo_recusa}”</dd>
            </>
          )}
        </dl>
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

  const contagem = contarHistorico(historico, agora)
  const historicoFiltrado = filtro === 'todos' ? historico : historico.filter((p) => statusEfetivo(p.status, p.reserva.inicio, agora) === filtro)
  const abas: { id: 'todos' | StatusHistorico; rotulo: string }[] = [
    { id: 'todos', rotulo: 'Todos' },
    { id: 'aceito', rotulo: 'Aceitos' },
    { id: 'recusado', rotulo: 'Recusados' },
    { id: 'desistido', rotulo: 'Desistências' },
    { id: 'expirado', rotulo: 'Expirados' },
  ]

  return (
    <div className="grid gap-8">
      <section className="grid gap-3" aria-labelledby="titulo-pendentes">
        <h2 id="titulo-pendentes" className="flex items-center gap-2 text-base font-semibold">
          Aguardando decisão
          <span className="rounded-full bg-primary px-2 py-0.5 text-xs font-semibold text-primary-foreground">{pendentes.length}</span>
        </h2>
        {pendentes.length === 0 ? (
          <p className="rounded-xl border border-dashed bg-card px-4 py-6 text-center text-sm text-muted-foreground">
            Nenhum pedido aguardando decisão.
          </p>
        ) : (
          <ul className="grid gap-3">{pendentes.map(item)}</ul>
        )}
      </section>

      <section className="grid gap-3" aria-labelledby="titulo-historico">
        <h2 id="titulo-historico" className="text-base font-semibold">
          Histórico
        </h2>
        <div className="-mx-3 flex gap-1.5 overflow-x-auto px-3 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0" role="tablist">
          {abas.map((a) => {
            const n = contagem[a.id]
            const ativo = filtro === a.id
            return (
              <button
                key={a.id}
                type="button"
                role="tab"
                aria-selected={ativo}
                onClick={() => setFiltro(a.id)}
                className={cn(
                  'flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium transition-colors',
                  ativo ? 'border-transparent bg-foreground text-background' : 'bg-card hover:bg-muted',
                )}
              >
                {a.rotulo}
                <span className={cn('rounded-full px-1.5 text-xs tabular-nums', ativo ? 'bg-background/20' : 'bg-muted')}>{n}</span>
              </button>
            )
          })}
        </div>
        {historicoFiltrado.length === 0 ? (
          <p className="rounded-xl border border-dashed bg-card px-4 py-6 text-center text-sm text-muted-foreground">
            {historico.length === 0 ? 'Nenhum pedido encerrado ainda.' : 'Nenhum pedido neste filtro.'}
          </p>
        ) : (
          <div className="grid gap-6">
            {agruparPorMes(historicoFiltrado).map((g) => (
              <div key={g.titulo} className="grid gap-3">
                <h3 className="flex items-center gap-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  {g.titulo}
                  <span className="h-px flex-1 bg-border" aria-hidden />
                </h3>
                <ul className="grid gap-3">{g.pedidos.map(item)}</ul>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  )
}
