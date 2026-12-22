'use client'

import { format, parseISO } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { ROTULO_MOTIVO, type FalhaSerie } from '@/lib/series/motivos'

export type ResumoSerie = { titulo: string; falhas: FalhaSerie[] }

/** Resultado de uma operação em série: o que ficou de fora e por quê. */
export function ResumoSerieDialog({ resumo, onClose }: { resumo: ResumoSerie | null; onClose: () => void }) {
  return (
    <Dialog open={!!resumo} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        {resumo && (
          <>
            <DialogHeader>
              <DialogTitle>{resumo.titulo}</DialogTitle>
              <DialogDescription>
                {resumo.falhas.length === 1 ? 'Esta data ficou de fora:' : 'Estas datas ficaram de fora:'}
              </DialogDescription>
            </DialogHeader>
            <ul className="grid max-h-64 gap-1.5 overflow-y-auto text-sm">
              {resumo.falhas.map((f) => (
                <li key={`${f.data}-${f.motivo}`} className="flex items-center justify-between gap-3 rounded-md border px-3 py-1.5">
                  <span className="font-medium tabular-nums first-letter:uppercase">
                    {format(parseISO(f.data), "EEE, dd/MM/yyyy", { locale: ptBR })}
                  </span>
                  <span className="text-muted-foreground">{ROTULO_MOTIVO[f.motivo]}</span>
                </li>
              ))}
            </ul>
            <DialogFooter>
              <Button onClick={onClose}>Entendi</Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
