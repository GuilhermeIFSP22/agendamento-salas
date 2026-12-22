'use client'

import { useState } from 'react'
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
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'

/** Confirmação com campo de motivo (até 500 caracteres); com `obrigatorio`, só confirma com o motivo preenchido. */
export function ConfirmarComMotivo(props: {
  /** Botão que abre a janela. Sem gatilho, a janela é controlada por `aberto`/`onAbertoChange`. */
  gatilho?: React.ReactNode
  aberto?: boolean
  onAbertoChange?: (aberto: boolean) => void
  variante?: 'default' | 'destructive' | 'outline'
  tamanho?: 'default' | 'sm'
  titulo: string
  descricao: string
  rotuloMotivo: string
  confirmar: string
  disabled: boolean
  obrigatorio?: boolean
  onConfirmar: (motivo: string) => void
}) {
  const [motivo, setMotivo] = useState('')
  const faltaMotivo = !!props.obrigatorio && !motivo.trim()
  return (
    <AlertDialog
      {...(props.aberto !== undefined ? { open: props.aberto } : {})}
      onOpenChange={(o) => {
        setMotivo('')
        props.onAbertoChange?.(o)
      }}
    >
      {props.gatilho && (
        <AlertDialogTrigger render={<Button variant={props.variante ?? 'default'} size={props.tamanho ?? 'default'} disabled={props.disabled} />}>
          {props.gatilho}
        </AlertDialogTrigger>
      )}
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{props.titulo}</AlertDialogTitle>
          <AlertDialogDescription>{props.descricao}</AlertDialogDescription>
        </AlertDialogHeader>
        <div className="grid gap-2">
          <Label htmlFor="motivo-cancelamento">{props.rotuloMotivo}</Label>
          <Textarea
            id="motivo-cancelamento"
            rows={3}
            maxLength={500}
            required={props.obrigatorio}
            aria-invalid={faltaMotivo || undefined}
            placeholder={props.obrigatorio ? 'Explique por que o cancelamento foi recusado' : undefined}
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
          />
          <span className="text-right text-xs text-muted-foreground tabular-nums">{motivo.length}/500</span>
        </div>
        <AlertDialogFooter>
          <AlertDialogCancel>Voltar</AlertDialogCancel>
          <AlertDialogAction disabled={faltaMotivo} onClick={() => props.onConfirmar(motivo.trim())}>
            {props.confirmar}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
