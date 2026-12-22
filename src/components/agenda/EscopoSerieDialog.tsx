'use client'

import { RepeatIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'

export type EscopoSerie = 'so-esta' | 'proximas'

const TEXTO = {
  editar: {
    titulo: 'Alterar sessão de uma série',
    descricao: 'Esta reserva faz parte de uma série. A alteração vale só para esta sessão ou também para as próximas?',
  },
  cancelar: {
    titulo: 'Cancelar sessão de uma série',
    descricao: 'Esta reserva faz parte de uma série. Cancelar só esta sessão ou também as próximas?',
  },
} as const

/** Pergunta o alcance de uma mudança numa sessão de série. */
export function EscopoSerieDialog(props: {
  aberto: boolean
  acao: 'editar' | 'cancelar'
  onEscolher: (escopo: EscopoSerie) => void
  onVoltar: () => void
}) {
  const t = TEXTO[props.acao]
  return (
    <Dialog open={props.aberto} onOpenChange={(o) => !o && props.onVoltar()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <RepeatIcon className="size-4 text-muted-foreground" />
            {t.titulo}
          </DialogTitle>
          <DialogDescription>{t.descricao}</DialogDescription>
        </DialogHeader>
        <DialogFooter className="flex-col gap-2 sm:flex-row">
          <Button variant="ghost" onClick={props.onVoltar}>
            Voltar
          </Button>
          <Button variant="outline" onClick={() => props.onEscolher('so-esta')}>
            Só esta sessão
          </Button>
          <Button variant={props.acao === 'cancelar' ? 'destructive' : 'default'} onClick={() => props.onEscolher('proximas')}>
            Esta e as próximas
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
