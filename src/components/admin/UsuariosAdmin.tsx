'use client'

import { useState, useTransition } from 'react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { NativeSelect } from '@/components/ui/native-select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { alterarAtivo, alterarPerfil, convidarUsuario, type PerfilEquipe } from '@/app/(app)/admin/usuarios/actions'
import type { Profile } from '@/lib/types/domain'

export function UsuariosAdmin({ usuarios, euId }: { usuarios: Profile[]; euId: string }) {
  const [convite, setConvite] = useState({ email: '', nome: '', role: 'secretaria' as PerfilEquipe })
  const [pending, startTransition] = useTransition()

  const run = (p: Promise<{ ok: boolean; error?: string }>, ok: string, after?: () => void) =>
    startTransition(async () => {
      const res = await p
      if (res.ok) {
        toast.success(ok)
        after?.()
      } else toast.error(res.error)
    })

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_22rem]">
      <Card>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Nome</TableHead>
                <TableHead className="hidden md:table-cell">E-mail</TableHead>
                <TableHead>Perfil</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Ações</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {usuarios.map((u) => {
                const eu = u.id === euId
                return (
                  <TableRow key={u.id}>
                    <TableCell className="font-medium">
                      {u.nome || '—'} {eu && <Badge variant="secondary" className="ml-1">você</Badge>}
                    </TableCell>
                    <TableCell className="hidden md:table-cell">{u.email}</TableCell>
                    <TableCell>
                      <NativeSelect
                        className="w-32"
                        disabled={eu || pending}
                        value={u.role}
                        aria-label={`Perfil de ${u.nome}`}
                        onChange={(e) => run(alterarPerfil(u.id, e.target.value as PerfilEquipe), 'Perfil atualizado')}
                      >
                        <option value="secretaria">Secretária</option>
                        <option value="admin">Administrador</option>
                      </NativeSelect>
                    </TableCell>
                    <TableCell>{u.ativo ? <Badge>Ativo</Badge> : <Badge variant="secondary">Inativo</Badge>}</TableCell>
                    <TableCell className="text-right">
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={eu || pending}
                        onClick={() => run(alterarAtivo(u.id, !u.ativo), u.ativo ? 'Usuário desativado' : 'Usuário reativado')}
                      >
                        {u.ativo ? 'Desativar' : 'Reativar'}
                      </Button>
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Convidar usuário</CardTitle>
          <CardDescription>A pessoa recebe um e-mail para definir a própria senha.</CardDescription>
        </CardHeader>
        <CardContent>
          <form
            className="grid gap-3"
            onSubmit={(e) => {
              e.preventDefault()
              run(convidarUsuario(convite), 'Convite enviado', () => setConvite({ email: '', nome: '', role: 'secretaria' }))
            }}
          >
            <div className="grid gap-1.5">
              <Label htmlFor="cnome">Nome</Label>
              <Input id="cnome" required value={convite.nome} onChange={(e) => setConvite({ ...convite, nome: e.target.value })} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="cemail">E-mail</Label>
              <Input id="cemail" type="email" required value={convite.email} onChange={(e) => setConvite({ ...convite, email: e.target.value })} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="crole">Perfil</Label>
              <NativeSelect id="crole" value={convite.role} onChange={(e) => setConvite({ ...convite, role: e.target.value as PerfilEquipe })}>
                <option value="secretaria">Secretária</option>
                <option value="admin">Administrador</option>
              </NativeSelect>
            </div>
            <Button type="submit" disabled={pending}>{pending ? 'Enviando…' : 'Enviar convite'}</Button>
          </form>
        </CardContent>
      </Card>
    </div>
  )
}
