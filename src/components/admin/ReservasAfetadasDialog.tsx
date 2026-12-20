'use client'

import Link from 'next/link'
import { format } from 'date-fns'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { toSaoPauloDate } from '@/lib/reservas/calendar'
import type { ReservaAfetada } from '@/lib/admin/guard'

/** Lista as reservas futuras que impedem a mudança, com atalho para a agenda naquele dia. */
export function ReservasAfetadasDialog({ afetadas, onClose }: { afetadas: ReservaAfetada[] | null; onClose: () => void }) {
  return (
    <Dialog open={!!afetadas} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Existem reservas futuras afetadas</DialogTitle>
          <DialogDescription>
            Remarque ou cancele estas reservas na agenda e tente novamente.
          </DialogDescription>
        </DialogHeader>
        <ul className="grid max-h-72 gap-2 overflow-y-auto text-sm">
          {afetadas?.map((r) => {
            const ini = toSaoPauloDate(r.inicio)
            return (
              <li key={r.id} className="flex items-center justify-between gap-3 rounded-md border px-3 py-2">
                <div className="min-w-0">
                  <p className="truncate font-medium">{r.titulo}</p>
                  <p className="text-muted-foreground">
                    {r.sala} · {format(ini, 'dd/MM/yyyy HH:mm')}–{format(toSaoPauloDate(r.fim), 'HH:mm')}
                  </p>
                </div>
                <Link className="shrink-0 text-primary hover:underline" href={`/agenda?data=${format(ini, 'yyyy-MM-dd')}`}>
                  Abrir na agenda
                </Link>
              </li>
            )
          })}
        </ul>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Fechar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
