'use client'

import { useState, useTransition } from 'react'
import { format } from 'date-fns'
import { toast } from 'sonner'
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { SalasLiberadasDialog } from './SalasLiberadasDialog'
import { aprovarSolicitacao, recusarSolicitacao } from '@/app/(app)/admin/clientes/actions'
import type { Sala } from '@/lib/types/domain'

export type Pedido = {
  id: string
  nome: string
  email: string
  telefone: string
  created_at: string
  /** Nome do cliente sem login que já usa este e-mail (a aprovação liga o login a ele). */
  cliente_existente: string | null
}

export function PedidosAcesso({ pedidos, salas }: { pedidos: Pedido[]; salas: Sala[] }) {
  const [aprovando, setAprovando] = useState<Pedido | null>(null)
  const [pending, startTransition] = useTransition()
  if (pedidos.length === 0) return null

  function aprovar(ids: string[]) {
    if (!aprovando) return
    startTransition(async () => {
      const res = await aprovarSolicitacao(aprovando.id, ids)
      if (!res.ok) return void toast.error(res.error)
      toast.success(`Acesso aprovado. ${aprovando.nome} vai receber um e-mail para criar a senha.`)
      setAprovando(null)
    })
  }

  function recusar(p: Pedido) {
    startTransition(async () => {
      const res = await recusarSolicitacao(p.id)
      if (res.ok) toast.success('Pedido recusado')
      else toast.error(res.error)
    })
  }

  return (
    <Card className="border-amber-300">
      <CardHeader>
        <CardTitle>Pedidos de acesso ({pedidos.length})</CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="grid divide-y">
          {pedidos.map((p) => (
            <li key={p.id} className="flex flex-col gap-1 py-3 text-sm md:flex-row md:flex-wrap md:items-center md:gap-x-3 md:py-2">
              <span className="font-medium">{p.nome}</span>
              <span className="break-all text-muted-foreground">{p.email}</span>
              <span className="text-muted-foreground">{p.telefone}</span>
              <span className="text-xs text-muted-foreground">pedido em {format(new Date(p.created_at), 'dd/MM/yyyy HH:mm')}</span>
              <span className="mt-1 flex gap-2 md:mt-0 md:ml-auto md:gap-1">
                <Button size="sm" className="max-md:h-9 max-md:flex-1" disabled={pending} onClick={() => setAprovando(p)}>Aprovar</Button>
                <AlertDialog>
                  <AlertDialogTrigger render={<Button size="sm" variant="ghost" className="text-destructive max-md:h-9 max-md:flex-1" disabled={pending} />}>
                    Recusar
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>Recusar o pedido de {p.nome}?</AlertDialogTitle>
                      <AlertDialogDescription>O pedido será apagado e nenhum e-mail será enviado.</AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Voltar</AlertDialogCancel>
                      <AlertDialogAction onClick={() => recusar(p)}>Recusar</AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              </span>
            </li>
          ))}
        </ul>
      </CardContent>
      <SalasLiberadasDialog
        aberto={!!aprovando}
        titulo={`Aprovar ${aprovando?.nome ?? ''}`}
        descricao={aprovando ? descricaoAprovacao(aprovando) : undefined}
        salas={salas}
        iniciais={[]}
        confirmar="Aprovar e enviar convite"
        pendente={pending}
        onConfirmar={aprovar}
        onClose={() => setAprovando(null)}
      />
    </Card>
  )
}

function descricaoAprovacao(p: Pedido): string {
  const base = `${p.email} · ${p.telefone}. Marque as salas que este profissional pode locar.`
  return p.cliente_existente
    ? `${base} Já existe o cliente "${p.cliente_existente}" com este e-mail: o acesso será ligado a ele, mantendo o histórico de reservas.`
    : base
}
