'use client'

import { useMemo, useState, useTransition } from 'react'
import { toast } from 'sonner'
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { excluirCliente, salvarCliente, type ClienteInput } from '@/app/(app)/admin/clientes/actions'
import type { Cliente } from '@/lib/types/domain'

const CAMPOS: { k: 'nome' | 'documento' | 'email' | 'telefone'; label: string; type?: string }[] = [
  { k: 'nome', label: 'Nome' },
  { k: 'documento', label: 'CPF/CNPJ' },
  { k: 'email', label: 'E-mail', type: 'email' },
  { k: 'telefone', label: 'Telefone' },
]

export function ClientesAdmin({ clientes }: { clientes: Cliente[] }) {
  const [edit, setEdit] = useState<ClienteInput | null>(null)
  const [busca, setBusca] = useState('')
  const [pending, startTransition] = useTransition()
  const lista = useMemo(
    () => clientes.filter((c) => `${c.nome} ${c.email ?? ''} ${c.documento ?? ''}`.toLowerCase().includes(busca.toLowerCase())),
    [clientes, busca],
  )

  function salvar(e: React.FormEvent) {
    e.preventDefault()
    if (!edit) return
    startTransition(async () => {
      const res = await salvarCliente(edit)
      if (!res.ok) return void toast.error(res.error)
      toast.success('Cliente salvo')
      setEdit(null)
    })
  }

  function excluir(id: string) {
    startTransition(async () => {
      const res = await excluirCliente(id)
      if (res.ok) toast.success('Cliente excluído')
      else toast.error(res.error)
    })
  }

  return (
    <Card>
      <CardContent className="grid gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Input placeholder="Buscar cliente…" className="max-w-xs" value={busca} onChange={(e) => setBusca(e.target.value)} />
          <Button className="ml-auto" onClick={() => setEdit({ nome: '', documento: null, email: null, telefone: null })}>
            Novo cliente
          </Button>
        </div>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Nome</TableHead>
              <TableHead className="hidden md:table-cell">CPF/CNPJ</TableHead>
              <TableHead className="hidden md:table-cell">E-mail</TableHead>
              <TableHead>Telefone</TableHead>
              <TableHead className="text-right">Ações</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {lista.map((c) => (
              <TableRow key={c.id}>
                <TableCell className="font-medium">{c.nome}</TableCell>
                <TableCell className="hidden md:table-cell">{c.documento ?? '—'}</TableCell>
                <TableCell className="hidden md:table-cell">{c.email ?? '—'}</TableCell>
                <TableCell>{c.telefone ?? '—'}</TableCell>
                <TableCell className="space-x-1 text-right">
                  <Button variant="ghost" size="sm" onClick={() => setEdit({ ...c })}>Editar</Button>
                  <AlertDialog>
                    <AlertDialogTrigger render={<Button variant="ghost" size="sm" className="text-destructive" disabled={pending} />}>
                      Excluir
                    </AlertDialogTrigger>
                    <AlertDialogContent>
                      <AlertDialogHeader>
                        <AlertDialogTitle>Excluir {c.nome}?</AlertDialogTitle>
                        <AlertDialogDescription>
                          Só é possível excluir clientes sem reservas. Esta ação não pode ser desfeita.
                        </AlertDialogDescription>
                      </AlertDialogHeader>
                      <AlertDialogFooter>
                        <AlertDialogCancel>Voltar</AlertDialogCancel>
                        <AlertDialogAction onClick={() => excluir(c.id)}>Excluir</AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
                </TableCell>
              </TableRow>
            ))}
            {lista.length === 0 && (
              <TableRow>
                <TableCell colSpan={5} className="py-6 text-center text-muted-foreground">Nenhum cliente.</TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </CardContent>

      <Dialog open={!!edit} onOpenChange={(o) => !o && setEdit(null)}>
        <DialogContent>
          {edit && (
            <form onSubmit={salvar} className="grid gap-4">
              <DialogHeader>
                <DialogTitle>{edit.id ? 'Editar cliente' : 'Novo cliente'}</DialogTitle>
              </DialogHeader>
              {CAMPOS.map((f) => (
                <div key={f.k} className="grid gap-2">
                  <Label htmlFor={f.k}>{f.label}</Label>
                  <Input
                    id={f.k}
                    type={f.type ?? 'text'}
                    required={f.k === 'nome'}
                    value={(edit[f.k] as string | null) ?? ''}
                    onChange={(e) => setEdit({ ...edit, [f.k]: e.target.value || (f.k === 'nome' ? '' : null) })}
                  />
                </div>
              ))}
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setEdit(null)}>Cancelar</Button>
                <Button type="submit" disabled={pending}>{pending ? 'Salvando…' : 'Salvar'}</Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </Card>
  )
}
