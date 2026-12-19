'use client'

import { useTransition } from 'react'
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
import { Separator } from '@/components/ui/separator'
import { HistoricoReserva } from './HistoricoReserva'
import { cancelarReserva } from '@/app/(app)/agenda/actions'
import { toSaoPauloDate } from '@/lib/reservas/calendar'
import type { Cliente, Reserva, Role, Sala } from '@/lib/types/domain'

export function ReservaPainel(props: {
  reserva: Reserva | null
  editavel: boolean
  role: Role
  salas: Sala[]
  clientes: Cliente[]
  onClose: () => void
  onEditar: (r: Reserva) => void
  onCancelada: (id: string) => void
}) {
  const r = props.reserva
  const [pending, startTransition] = useTransition()
  const sala = props.salas.find((s) => s.id === r?.sala_id)
  const cliente = props.clientes.find((c) => c.id === r?.cliente_id)

  function cancelar() {
    if (!r) return
    startTransition(async () => {
      const res = await cancelarReserva(r.id)
      if (!res.ok) {
        toast.error(res.error)
        return
      }
      toast.success('Reserva cancelada')
      props.onCancelada(r.id)
      props.onClose()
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
              <DialogDescription>
                {!props.editavel && <Badge variant="secondary">Somente leitura</Badge>}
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

            {props.editavel && (
              <DialogFooter>
                <AlertDialog>
                  <AlertDialogTrigger render={<Button variant="destructive" disabled={pending} />}>
                    Cancelar reserva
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
                      <AlertDialogAction onClick={cancelar}>Cancelar reserva</AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
                <Button onClick={() => props.onEditar(r)}>Editar</Button>
              </DialogFooter>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
