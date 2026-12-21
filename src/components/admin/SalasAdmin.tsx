'use client'

import { useState, useTransition } from 'react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { NativeSelect } from '@/components/ui/native-select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Textarea } from '@/components/ui/textarea'
import { ReservasAfetadasDialog } from './ReservasAfetadasDialog'
import { desativarSala, reativarSala, salvarSala, type SalaInput } from '@/app/(app)/admin/salas/actions'
import type { ReservaAfetada } from '@/lib/admin/guard'
import { ROTULO_CATEGORIA } from '@/lib/acesso/categoria'
import type { Sala } from '@/lib/types/domain'

const CORES = ['#2563eb', '#16a34a', '#dc2626', '#9333ea', '#ea580c', '#0891b2', '#ca8a04', '#db2777', '#4f46e5', '#0d9488']

export function SalasAdmin({ salas }: { salas: Sala[] }) {
  const [edit, setEdit] = useState<SalaInput | null>(null)
  const [afetadas, setAfetadas] = useState<ReservaAfetada[] | null>(null)
  const [pending, startTransition] = useTransition()

  function alternar(s: Sala) {
    startTransition(async () => {
      const res = s.ativa ? await desativarSala(s.id) : await reativarSala(s.id)
      if (res.ok) toast.success(s.ativa ? `${s.nome} desativada` : `${s.nome} reativada`)
      else if ('afetadas' in res && res.afetadas) setAfetadas(res.afetadas)
      else toast.error(res.error)
    })
  }

  function salvar(e: React.FormEvent) {
    e.preventDefault()
    if (!edit) return
    startTransition(async () => {
      const res = await salvarSala(edit)
      if (!res.ok) return void toast.error(res.error)
      toast.success('Sala salva')
      setEdit(null)
    })
  }

  return (
    <Card>
      <CardContent className="grid gap-3">
        <div className="flex justify-end">
          <Button onClick={() => setEdit({ nome: '', capacidade: null, descricao: null, cor: CORES[salas.length % CORES.length], categoria: 'locatario' })}>
            Nova sala
          </Button>
        </div>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Sala</TableHead>
              <TableHead>Categoria</TableHead>
              <TableHead className="text-right">Capacidade</TableHead>
              <TableHead className="hidden md:table-cell">Descrição</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Ações</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {salas.map((s) => (
              <TableRow key={s.id}>
                <TableCell className="font-medium">
                  <span className="mr-2 inline-block size-2.5 rounded-full align-middle" style={{ background: s.cor }} />
                  {s.nome}
                </TableCell>
                <TableCell>
                  <Badge variant={s.categoria === 'sublocatario' ? 'default' : 'outline'}>{ROTULO_CATEGORIA[s.categoria]}</Badge>
                </TableCell>
                <TableCell className="text-right tabular-nums">{s.capacidade ?? '—'}</TableCell>
                <TableCell className="hidden max-w-xs truncate text-muted-foreground md:table-cell">{s.descricao}</TableCell>
                <TableCell>{s.ativa ? <Badge>Ativa</Badge> : <Badge variant="secondary">Inativa</Badge>}</TableCell>
                <TableCell className="space-x-1 text-right">
                  <Button variant="ghost" size="sm" onClick={() => setEdit({ id: s.id, nome: s.nome, capacidade: s.capacidade, descricao: s.descricao, cor: s.cor, categoria: s.categoria })}>
                    Editar
                  </Button>
                  <Button variant="outline" size="sm" disabled={pending} onClick={() => alternar(s)}>
                    {s.ativa ? 'Desativar' : 'Reativar'}
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>

      <Dialog open={!!edit} onOpenChange={(o) => !o && setEdit(null)}>
        <DialogContent>
          {edit && (
            <form onSubmit={salvar} className="grid gap-4">
              <DialogHeader>
                <DialogTitle>{edit.id ? 'Editar sala' : 'Nova sala'}</DialogTitle>
              </DialogHeader>
              <div className="grid gap-2">
                <Label htmlFor="nome">Nome</Label>
                <Input id="nome" required value={edit.nome} onChange={(e) => setEdit({ ...edit, nome: e.target.value })} />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="categoria">Categoria</Label>
                <NativeSelect
                  id="categoria"
                  value={edit.categoria}
                  onChange={(e) => setEdit({ ...edit, categoria: e.target.value as Sala['categoria'] })}
                >
                  <option value="locatario">Locatário</option>
                  <option value="sublocatario">Sublocatário</option>
                </NativeSelect>
                <p className="text-xs text-muted-foreground">Define quem faz as locações. A secretária vê só as salas de Sublocatário.</p>
              </div>
              <div className="grid gap-2">
                <Label htmlFor="cap">Capacidade (pessoas)</Label>
                <Input id="cap" type="number" min={1} value={edit.capacidade?.toString() ?? ''} onChange={(e) => setEdit({ ...edit, capacidade: e.target.value ? Number(e.target.value) : null })} />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="desc">Descrição</Label>
                <Textarea id="desc" rows={2} value={edit.descricao ?? ''} onChange={(e) => setEdit({ ...edit, descricao: e.target.value || null })} />
              </div>
              <div className="grid gap-2">
                <Label>Cor na agenda</Label>
                <div className="flex flex-wrap gap-2">
                  {CORES.map((c) => (
                    <button
                      key={c}
                      type="button"
                      aria-label={`Cor ${c}`}
                      aria-pressed={edit.cor === c}
                      onClick={() => setEdit({ ...edit, cor: c })}
                      className="size-7 rounded-full ring-offset-2 aria-pressed:ring-2 aria-pressed:ring-foreground"
                      style={{ background: c }}
                    />
                  ))}
                </div>
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setEdit(null)}>Cancelar</Button>
                <Button type="submit" disabled={pending}>{pending ? 'Salvando…' : 'Salvar'}</Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
      <ReservasAfetadasDialog afetadas={afetadas} onClose={() => setAfetadas(null)} />
    </Card>
  )
}
