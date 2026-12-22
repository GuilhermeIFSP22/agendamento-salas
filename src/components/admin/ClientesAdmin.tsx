'use client'

import { useMemo, useState, useTransition } from 'react'
import { toast } from 'sonner'
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from '@/components/ui/alert-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { SalasLiberadasDialog } from './SalasLiberadasDialog'
import { contarReservasFora, excluirCliente, salvarCliente, salvarSalasCliente, type ClienteInput } from '@/app/(app)/admin/clientes/actions'
import { alterarAtivo } from '@/app/(app)/admin/usuarios/actions'
import { categoriaDoCliente, ROTULO_CATEGORIA } from '@/lib/acesso/categoria'
import type { Cliente, Sala } from '@/lib/types/domain'
import { cn } from '@/lib/utils'

/** Cliente com os dados de acesso (profissionais têm login ligado). */
export type ClienteLinha = Cliente & { profile_id: string | null; ativo: boolean | null; salas: string[] }

const CAMPOS: { k: 'nome' | 'documento' | 'email' | 'telefone'; label: string; type?: string }[] = [
  { k: 'nome', label: 'Nome' },
  { k: 'documento', label: 'CPF/CNPJ' },
  { k: 'email', label: 'E-mail', type: 'email' },
  { k: 'telefone', label: 'Telefone' },
]

export function ClientesAdmin({ clientes, salas }: { clientes: ClienteLinha[]; salas: Sala[] }) {
  const [edit, setEdit] = useState<ClienteInput | null>(null)
  const [editSalas, setEditSalas] = useState<ClienteLinha | null>(null)
  const [aviso, setAviso] = useState<{ ids: string[]; texto: string } | null>(null)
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

  function salvarSalas(ids: string[]) {
    if (!editSalas) return
    const c = editSalas
    startTransition(async () => {
      // 1º clique: avisa se há reservas futuras nas salas removidas; 2º clique (mesma seleção) confirma.
      const confirmado = aviso && aviso.ids.join() === ids.join()
      if (!confirmado) {
        const n = await contarReservasFora(c.id, ids)
        if (!n.ok) return void toast.error(n.error)
        if (n.data > 0) {
          setAviso({ ids, texto: `Este profissional tem ${n.data} reserva(s) futura(s) nas salas removidas. Elas continuam valendo, mas ele deixa de vê-las. Clique em Salvar de novo para confirmar.` })
          return
        }
      }
      const res = await salvarSalasCliente(c.id, ids)
      if (!res.ok) return void toast.error(res.error)
      toast.success('Salas atualizadas')
      setEditSalas(null)
      setAviso(null)
    })
  }

  function alternarAcesso(c: ClienteLinha) {
    if (!c.profile_id) return
    startTransition(async () => {
      const res = await alterarAtivo(c.profile_id!, !c.ativo)
      if (res.ok) toast.success(c.ativo ? 'Acesso desativado' : 'Acesso reativado')
      else toast.error(res.error)
    })
  }

  const acesso = (c: ClienteLinha) =>
    !c.profile_id ? (
      <span className="text-muted-foreground">sem login</span>
    ) : c.ativo ? (
      <Badge>Ativo</Badge>
    ) : (
      <Badge variant="secondary">Desativado</Badge>
    )

  const acoes = (c: ClienteLinha, mobile = false) => {
    const tam = mobile ? 'h-9' : undefined
    return (
      <>
        {c.profile_id && (
          <>
            <Button variant="outline" size="sm" className={tam} disabled={pending} onClick={() => { setAviso(null); setEditSalas(c) }}>Salas</Button>
            <Button variant="ghost" size="sm" className={tam} disabled={pending} onClick={() => alternarAcesso(c)}>
              {c.ativo ? 'Desativar acesso' : 'Reativar acesso'}
            </Button>
          </>
        )}
        <Button variant="ghost" size="sm" className={tam} onClick={() => setEdit({ id: c.id, nome: c.nome, documento: c.documento, email: c.email, telefone: c.telefone })}>Editar</Button>
        <AlertDialog>
          <AlertDialogTrigger render={<Button variant="ghost" size="sm" className={cn('text-destructive', tam)} disabled={pending} />}>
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
      </>
    )
  }

  return (
    <Card>
      <CardContent className="grid gap-3">
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
          <Input placeholder="Buscar cliente…" className="sm:max-w-xs" value={busca} onChange={(e) => setBusca(e.target.value)} />
          <Button className="max-sm:h-9 sm:ml-auto" onClick={() => setEdit({ nome: '', documento: null, email: null, telefone: null })}>
            Novo cliente
          </Button>
        </div>
        {/* Celular: um cartão por cliente, com as ações sempre visíveis. */}
        <ul className="grid gap-2 md:hidden">
          {lista.map((c) => (
            <li key={c.id} className="grid gap-2 rounded-lg border p-3 text-sm">
              <div className="flex items-start justify-between gap-2">
                <span className="min-w-0 break-words font-medium">{c.nome}</span>
                <span className="shrink-0">{acesso(c)}</span>
              </div>
              <div className="grid gap-0.5 text-muted-foreground">
                {c.email && <span className="break-all">{c.email}</span>}
                {(c.telefone || c.documento) && (
                  <span className="tabular-nums">{[c.telefone, c.documento].filter(Boolean).join(' · ')}</span>
                )}
                <span>
                  {rotuloCategoria(c, salas)}
                  {c.profile_id && ` · ${c.salas.length} ${c.salas.length === 1 ? 'sala' : 'salas'}`}
                </span>
              </div>
              <div className="flex flex-wrap gap-1">{acoes(c, true)}</div>
            </li>
          ))}
          {lista.length === 0 && <li className="py-6 text-center text-sm text-muted-foreground">Nenhum cliente.</li>}
        </ul>
        <div className="hidden md:block">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Nome</TableHead>
                <TableHead className="hidden md:table-cell">CPF/CNPJ</TableHead>
                <TableHead className="hidden md:table-cell">E-mail</TableHead>
                <TableHead>Telefone</TableHead>
                <TableHead>Categoria</TableHead>
                <TableHead className="text-right">Salas</TableHead>
                <TableHead>Acesso</TableHead>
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
                  <TableCell>{rotuloCategoria(c, salas)}</TableCell>
                  <TableCell className="text-right tabular-nums">{c.profile_id ? c.salas.length : '—'}</TableCell>
                  <TableCell>{acesso(c)}</TableCell>
                  <TableCell className="space-x-1 whitespace-nowrap text-right">{acoes(c)}</TableCell>
                </TableRow>
              ))}
              {lista.length === 0 && (
                <TableRow>
                  <TableCell colSpan={8} className="py-6 text-center text-muted-foreground">Nenhum cliente.</TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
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
      <SalasLiberadasDialog
        aberto={!!editSalas}
        titulo={`Salas de ${editSalas?.nome ?? ''}`}
        descricao="Marque as salas que este profissional pode locar."
        salas={salas}
        iniciais={editSalas?.salas ?? []}
        aviso={aviso?.texto}
        pendente={pending}
        onConfirmar={salvarSalas}
        onClose={() => { setEditSalas(null); setAviso(null) }}
      />
    </Card>
  )
}

function rotuloCategoria(c: ClienteLinha, salas: Sala[]): string {
  const cat = categoriaDoCliente(c.salas, salas)
  return cat ? ROTULO_CATEGORIA[cat] : '—'
}
