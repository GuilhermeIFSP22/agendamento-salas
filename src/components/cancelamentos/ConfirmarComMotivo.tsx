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

/** Confirmação com campo de motivo opcional (até 500 caracteres). */
export function ConfirmarComMotivo(props: {
  gatilho: React.ReactNode
  variante?: 'default' | 'destructive' | 'outline'
  tamanho?: 'default' | 'sm'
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
      <AlertDialogTrigger render={<Button variant={props.variante ?? 'default'} size={props.tamanho ?? 'default'} disabled={props.disabled} />}>
        {props.gatilho}
      </AlertDialogTrigger>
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
