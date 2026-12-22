'use client'

import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { FalhasSerieLista } from './FalhasSerieLista'
import type { FalhaSerie } from '@/lib/series/motivos'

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
            <FalhasSerieLista falhas={resumo.falhas} />
            <DialogFooter>
              <Button onClick={onClose}>Entendi</Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
