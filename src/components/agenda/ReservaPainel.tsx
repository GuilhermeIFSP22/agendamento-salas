'use client'

import { useState, useTransition } from 'react'
import { format } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import { CalendarIcon, DoorOpenIcon, StickyNoteIcon, UserIcon, HeartHandshakeIcon } from 'lucide-react'
import { toast } from 'sonner'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Separator } from '@/components/ui/separator'
import { HistoricoReserva } from './HistoricoReserva'
import { SerieSelo } from './SerieSelo'
import type { ResumoSerie } from './ResumoSerieDialog'
import { cancelarSerieAPartir } from '@/app/(app)/agenda/series-actions'
import { ConfirmarComMotivo } from '@/components/cancelamentos/ConfirmarComMotivo'
import { cancelarReserva } from '@/app/(app)/agenda/actions'
import { decidirCancelamento, desistirCancelamento, solicitarCancelamento } from '@/app/(app)/cancelamentos/actions'
import { acoesDoPainel, precisaAceite } from '@/lib/cancelamentos/regras'
import { toSaoPauloDate } from '@/lib/reservas/calendar'
import type { ActionResult, Cliente, PedidoCancelamento, Reserva, Role, Sala } from '@/lib/types/domain'

export function ReservaPainel(props: {
  reserva: Reserva | null
  editavel: boolean
  role: Role
  salas: Sala[]
  clientes: Cliente[]
  /** Pedido de cancelamento pendente desta reserva (se houver e se o usuário puder vê-lo). */
  pedido: PedidoCancelamento | null
  onClose: () => void
  onEditar: (r: Reserva) => void
  onCancelada: (id: string) => void
  /** Pedido como ficou depois de uma ação (atualiza a agenda sem esperar o Realtime). */
  onPedido: (p: PedidoCancelamento) => void
  /** Após cancelar "esta e as próximas": recarrega a agenda e mostra o resumo, se houver falhas. */
  onSerie?: (resumo: ResumoSerie | null) => void
}) {
  const r = props.reserva
  const [pending, startTransition] = useTransition()
  const [pedindoCancelamento, setPedindoCancelamento] = useState(false)
  const [cancelandoSerie, setCancelandoSerie] = useState(false)
  const sala = props.salas.find((s) => s.id === r?.sala_id)
  const cliente = props.clientes.find((c) => c.id === r?.cliente_id)
  const agora = new Date()
  const profissional = props.role === 'profissional'
  const pedido = props.pedido
  const aceite = !!r && profissional && precisaAceite(r.inicio, r.fim, agora)
  const emAndamento = !!r && new Date(r.inicio) <= agora
  const acoes = acoesDoPainel({ role: props.role, editavel: props.editavel, temPedido: !!pedido, aceite, emAndamento })

  function cancelarSerie(motivo: string) {
    if (!r) return
    startTransition(async () => {
      const res = await cancelarSerieAPartir(r.id, motivo || null)
      if (!res.ok) return void toast.error(res.error)
      const { canceladas, pedidosCriados, falhas } = res.data
      const partes = [`${canceladas} ${canceladas === 1 ? 'sessão cancelada' : 'sessões canceladas'}`]
      if (pedidosCriados) partes.push(`${pedidosCriados} ${pedidosCriados === 1 ? 'virou pedido' : 'viraram pedidos'} de cancelamento`)
      const titulo = partes.join(' · ')
      if (falhas.length === 0) toast.success(titulo)
      props.onSerie?.(falhas.length ? { titulo, falhas } : null)
    })
  }

  function executar(acao: () => Promise<ActionResult<PedidoCancelamento | null>>, sucesso: string, fechar: boolean, cancelada = false) {
    if (!r) return
    startTransition(async () => {
      const res = await acao()
      if (!res.ok) return void toast.error(res.error)
      toast.success(sucesso)
      if (res.data) props.onPedido(res.data)
      if (cancelada) props.onCancelada(r.id)
      if (fechar) props.onClose()
    })
  }

  return (
    <>
    <Dialog open={!!r && !pedindoCancelamento && !cancelandoSerie} onOpenChange={(o) => !o && props.onClose()}>
      <DialogContent className="sm:max-w-lg">
        {r && (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <span className="size-3 rounded-full" style={{ background: sala?.cor }} />
                {r.titulo}
              </DialogTitle>
              <DialogDescription className="flex flex-wrap gap-1.5">
                {r.serie_id && <SerieSelo serieId={r.serie_id} ordem={r.serie_ordem} />}
                {!props.editavel && <Badge variant="secondary">Somente leitura</Badge>}
                {pedido && <Badge variant="outline" className="border-amber-400 text-amber-800">Cancelamento solicitado</Badge>}
              </DialogDescription>
            </DialogHeader>

            <dl className="grid gap-3 text-sm">
              <div className="flex items-center gap-2">
                <CalendarIcon className="size-4 text-muted-foreground" />
                <span className="first-letter:uppercase">
                  {format(toSaoPauloDate(r.inicio), "EEEE, dd 'de' MMMM", { locale: ptBR })} ·{' '}
                  {format(toSaoPauloDate(r.inicio), 'HH:mm')}–{format(toSaoPauloDate(r.fim), 'HH:mm')}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <DoorOpenIcon className="size-4 text-muted-foreground" />
                {sala?.nome ?? 'Sala'}
              </div>
              <div className="flex items-center gap-2">
                <UserIcon className="size-4 text-muted-foreground" />
                {cliente?.nome ?? 'Sem cliente'}
              </div>
              {r.paciente && (
                <div className="flex items-center gap-2">
                  <HeartHandshakeIcon className="size-4 text-muted-foreground" />
                  <span>
                    <span className="text-muted-foreground">Paciente: </span>
                    {r.paciente}
                  </span>
                </div>
              )}
              {r.observacoes && (
                <div className="flex items-start gap-2">
                  <StickyNoteIcon className="mt-0.5 size-4 text-muted-foreground" />
                  <p className="whitespace-pre-wrap">{r.observacoes}</p>
                </div>
              )}
            </dl>

            {pedido && (
              <div className="grid gap-1 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-950">
                <p className="font-medium">
                  {profissional ? 'Você pediu o cancelamento desta reserva.' : 'O profissional pediu o cancelamento desta reserva.'}
                </p>
                {pedido.motivo && <p>Motivo: “{pedido.motivo}”</p>}
                <p className="text-xs">
                  {emAndamento
                    ? 'A reserva já começou: o pedido expirou e a reserva continua valendo.'
                    : 'Enquanto não houver decisão, a reserva continua valendo e o horário segue ocupado.'}
                </p>
              </div>
            )}

            {props.role === 'admin' && (
              <>
                <Separator />
                <div className="grid gap-2">
                  <p className="text-sm font-medium">Histórico</p>
                  <div className="max-h-48 overflow-y-auto">
                    <HistoricoReserva reservaId={r.id} salas={props.salas} />
                  </div>
                </div>
              </>
            )}

            {Object.values(acoes).some(Boolean) && (
              <DialogFooter>
                {acoes.decidir && pedido && (
                  <>
                    <ConfirmarComMotivo
                      gatilho="Recusar"
                      variante="outline"
                      titulo="Recusar o cancelamento?"
                      descricao="A reserva continua valendo. O profissional verá a decisão na aba Cancelamentos."
                      rotuloMotivo="Motivo da recusa (obrigatório, o profissional verá)"
                      obrigatorio
                      confirmar="Recusar"
                      disabled={pending}
                      onConfirmar={(motivo) =>
                        executar(() => decidirCancelamento(pedido.id, false, motivo || null), 'Cancelamento recusado', false)
                      }
                    />
                    <AlertDialog>
                      <AlertDialogTrigger render={<Button variant="destructive" disabled={pending} />}>Aceitar cancelamento</AlertDialogTrigger>
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>Aceitar o cancelamento?</AlertDialogTitle>
                          <AlertDialogDescription>
                            A reserva será cancelada e o horário liberado na agenda. Ela entra como receita perdida.
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>Voltar</AlertDialogCancel>
                          <AlertDialogAction onClick={() => executar(() => decidirCancelamento(pedido.id, true), 'Cancelamento aceito', true, true)}>
                            Aceitar
                          </AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  </>
                )}
                {acoes.desistir && pedido && (
                  <Button
                    variant="outline"
                    disabled={pending || emAndamento}
                    onClick={() => executar(() => desistirCancelamento(pedido.id), 'Pedido de cancelamento retirado', false)}
                  >
                    Desistir do cancelamento
                  </Button>
                )}
                {acoes.avisoEmAndamento && (
                  <p className="text-sm text-muted-foreground">
                    A reserva já começou. Para cancelar, fale com a secretária ou o administrador.
                  </p>
                )}
                {acoes.solicitar && (
                  // Abre só a janela do motivo: o painel some e volta se a pessoa clicar em "Voltar".
                  <Button variant="destructive" disabled={pending} onClick={() => setPedindoCancelamento(true)}>
                    Solicitar cancelamento
                  </Button>
                )}
                {acoes.cancelarDireto && (
                  <AlertDialog>
                    <AlertDialogTrigger render={<Button variant="destructive" disabled={pending} />}>
                      {r.serie_id ? 'Cancelar só esta' : 'Cancelar reserva'}
                    </AlertDialogTrigger>
                    <AlertDialogContent>
                      <AlertDialogHeader>
                        <AlertDialogTitle>Cancelar esta reserva?</AlertDialogTitle>
                        <AlertDialogDescription>
                          O horário será liberado na agenda. A reserva continua registrada no histórico e nas análises.
                        </AlertDialogDescription>
                      </AlertDialogHeader>
                      <AlertDialogFooter>
                        <AlertDialogCancel>Voltar</AlertDialogCancel>
                        <AlertDialogAction onClick={() => executar(() => cancelarReserva(r.id), 'Reserva cancelada', true, true)}>
                          Cancelar reserva
                        </AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
                )}
                {r.serie_id && (acoes.cancelarDireto || acoes.solicitar) && (
                  // Como no pedido com menos de 24h: o painel some e volta se a pessoa clicar em "Voltar".
                  <Button variant="outline" disabled={pending} onClick={() => setCancelandoSerie(true)}>
                    Cancelar esta e as próximas
                  </Button>
                )}
                {acoes.editar && <Button onClick={() => props.onEditar(r)}>Editar</Button>}
              </DialogFooter>
            )}          </>
        )}
      </DialogContent>
    </Dialog>
    <ConfirmarComMotivo
      aberto={!!r && pedindoCancelamento}
      onAbertoChange={(aberto) => !aberto && setPedindoCancelamento(false)}
      titulo="Solicitar o cancelamento?"
      descricao="Faltam menos de 24h para esta reserva: o cancelamento precisa da aprovação da secretária ou do administrador. Até lá, a reserva continua valendo. Você acompanha o pedido na aba Cancelamentos."
      rotuloMotivo="Motivo (opcional)"
      confirmar="Enviar pedido"
      disabled={pending}
      onConfirmar={(motivo) => {
        if (!r) return
        // Confirmou: tudo some (o pedido aparece na agenda e na aba Cancelamentos).
        setPedindoCancelamento(false)
        props.onClose()
        executar(() => solicitarCancelamento(r.id, motivo || null), 'Pedido de cancelamento enviado', false)
      }}
    />
    <ConfirmarComMotivo
      aberto={!!r && cancelandoSerie}
      onAbertoChange={(aberto) => !aberto && setCancelandoSerie(false)}
      titulo="Cancelar esta e as próximas sessões?"
      descricao={
        profissional
          ? 'As sessões a partir desta serão canceladas. As que faltam menos de 24h viram pedido de cancelamento para aprovação.'
          : 'As sessões a partir desta serão canceladas. Elas continuam no histórico e nas análises.'
      }
      rotuloMotivo="Motivo (opcional)"
      confirmar="Cancelar sessões"
      disabled={pending}
      onConfirmar={(motivo) => {
        // Confirmou: tudo some; o resultado aparece no aviso (ou no resumo, se alguma sessão ficou de fora).
        setCancelandoSerie(false)
        props.onClose()
        cancelarSerie(motivo)
      }}
    />
    </>
  )
}
