'use client'

import { useState, useTransition } from 'react'
import { format } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import { CalendarIcon, DoorOpenIcon, StickyNoteIcon, UserIcon } from 'lucide-react'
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
import { Label } from '@/components/ui/label'
import { Separator } from '@/components/ui/separator'
import { Textarea } from '@/components/ui/textarea'
import { HistoricoReserva } from './HistoricoReserva'
import { cancelarReserva } from '@/app/(app)/agenda/actions'
import { decidirCancelamento, desistirCancelamento, solicitarCancelamento } from '@/app/(app)/cancelamentos/actions'
import { precisaAceite } from '@/lib/cancelamentos/regras'
import { toSaoPauloDate } from '@/lib/reservas/calendar'
import type { ActionResult, Cliente, PedidoCancelamento, Reserva, Role, Sala } from '@/lib/types/domain'

/** Confirmação com campo de motivo opcional. */
function ConfirmarComMotivo(props: {
  gatilho: React.ReactNode
  variante?: 'default' | 'destructive' | 'outline'
  titulo: string
  descricao: string
  rotuloMotivo: string
  confirmar: string
  disabled: boolean
  onConfirmar: (motivo: string) => void
}) {
  const [motivo, setMotivo] = useState('')
  return (
    <AlertDialog onOpenChange={(o) => o && setMotivo('')}>
      <AlertDialogTrigger render={<Button variant={props.variante ?? 'default'} disabled={props.disabled} />}>{props.gatilho}</AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{props.titulo}</AlertDialogTitle>
          <AlertDialogDescription>{props.descricao}</AlertDialogDescription>
        </AlertDialogHeader>
        <div className="grid gap-2">
          <Label htmlFor="motivo-cancelamento">{props.rotuloMotivo}</Label>
          <Textarea id="motivo-cancelamento" rows={3} maxLength={500} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
        </div>
        <AlertDialogFooter>
          <AlertDialogCancel>Voltar</AlertDialogCancel>
          <AlertDialogAction onClick={() => props.onConfirmar(motivo)}>{props.confirmar}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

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
}) {
  const r = props.reserva
  const [pending, startTransition] = useTransition()
  const sala = props.salas.find((s) => s.id === r?.sala_id)
  const cliente = props.clientes.find((c) => c.id === r?.cliente_id)
  const agora = new Date()
  const profissional = props.role === 'profissional'
  const pedido = props.pedido
  const aceite = !!r && profissional && precisaAceite(r.inicio, r.fim, agora)
  const emAndamento = !!r && new Date(r.inicio) <= agora
  const podeDecidir = !!pedido && !profissional && !emAndamento

  function executar(acao: () => Promise<ActionResult<null>>, sucesso: string, fechar: boolean, cancelada = false) {
    if (!r) return
    startTransition(async () => {
      const res = await acao()
      if (!res.ok) return void toast.error(res.error)
      toast.success(sucesso)
      if (cancelada) props.onCancelada(r.id)
      if (fechar) props.onClose()
    })
  }

  return (
    <Dialog open={!!r} onOpenChange={(o) => !o && props.onClose()}>
      <DialogContent className="sm:max-w-lg">
        {r && (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <span className="size-3 rounded-full" style={{ background: sala?.cor }} />
                {r.titulo}
              </DialogTitle>
              <DialogDescription className="flex flex-wrap gap-1.5">
                {!props.editavel && <Badge variant="secondary">Somente leitura</Badge>}
                {pedido && <Badge variant="outline" className="border-amber-400 text-amber-800">Cancelamento solicitado</Badge>}
              </DialogDescription>
            </DialogHeader>

            <dl className="grid gap-3 text-sm">
              <div className="flex items-center gap-2">
                <CalendarIcon className="size-4 text-muted-foreground" />
                <span className="capitalize">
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

            {podeDecidir && pedido && (
              <DialogFooter>
                <ConfirmarComMotivo
                  gatilho="Recusar"
                  variante="outline"
                  titulo="Recusar o cancelamento?"
                  descricao="A reserva continua valendo. O profissional verá a decisão na aba Cancelamentos."
                  rotuloMotivo="Motivo da recusa (opcional, o profissional verá)"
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
              </DialogFooter>
            )}

            {props.editavel && !podeDecidir && (
              <DialogFooter>
                {profissional && pedido ? (
                  <Button
                    variant="outline"
                    disabled={pending || emAndamento}
                    onClick={() => executar(() => desistirCancelamento(pedido.id), 'Pedido de cancelamento retirado', false)}
                  >
                    Desistir do cancelamento
                  </Button>
                ) : aceite && emAndamento ? (
                  <p className="text-sm text-muted-foreground">
                    A reserva já começou. Para cancelar, fale com a secretária ou o administrador.
                  </p>
                ) : aceite ? (
                  <ConfirmarComMotivo
                    gatilho="Solicitar cancelamento"
                    variante="destructive"
                    titulo="Solicitar o cancelamento?"
                    descricao="Faltam menos de 24h para esta reserva: o cancelamento precisa da aprovação da secretária ou do administrador. Até lá, a reserva continua valendo. Você acompanha o pedido na aba Cancelamentos."
                    rotuloMotivo="Motivo (opcional)"
                    confirmar="Enviar pedido"
                    disabled={pending}
                    onConfirmar={(motivo) =>
                      executar(() => solicitarCancelamento(r.id, motivo || null), 'Pedido de cancelamento enviado', false)
                    }
                  />
                ) : (
                  <AlertDialog>
                    <AlertDialogTrigger render={<Button variant="destructive" disabled={pending} />}>Cancelar reserva</AlertDialogTrigger>
                    <AlertDialogContent>
                      <AlertDialogHeader>
                        <AlertDialogTitle>Cancelar esta reserva?</AlertDialogTitle>
                        <AlertDialogDescription>
                          O horário será liberado na agenda. A reserva continua registrada no histórico e nas análises.
                        </AlertDialogDescription>
                      </AlertDialogHeader>
                      <AlertDialogFooter>
                        <AlertDialogCancel>Voltar</AlertDialogCancel>
                        <AlertDialogAction
                          onClick={() => executar(() => cancelarReserva(r.id), 'Reserva cancelada', true, true)}
                        >
                          Cancelar reserva
                        </AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
                )}
                {!(profissional && pedido) && <Button onClick={() => props.onEditar(r)}>Editar</Button>}
              </DialogFooter>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
