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
import {
  desativarSala,
  excluirValorMensal,
  reativarSala,
  salvarSala,
  salvarValorHora,
  salvarValorMensal,
  type SalaInput,
} from '@/app/(app)/admin/salas/actions'
import type { ReservaAfetada } from '@/lib/admin/guard'
import { ROTULO_CATEGORIA } from '@/lib/acesso/categoria'
import { formatMoeda } from '@/lib/dashboard/periodos'
import { rotuloValorSala, valorVigente, type ValorMensal } from '@/lib/financeiro/valores'
import type { Sala } from '@/lib/types/domain'

const CORES = ['#2563eb', '#16a34a', '#dc2626', '#9333ea', '#ea580c', '#0891b2', '#ca8a04', '#db2777', '#4f46e5', '#0d9488']

export type ValoresSalas = {
  hora: Record<string, number>
  mensais: Record<string, (ValorMensal & { id: string })[]>
}

type CamposValor = { hora: string; mensal: string; desde: string }

export function SalasAdmin({ salas, valores, hoje }: { salas: Sala[]; valores: ValoresSalas; hoje: string }) {
  const [edit, setEdit] = useState<SalaInput | null>(null)
  const [campos, setCampos] = useState<CamposValor>({ hora: '', mensal: '', desde: hoje })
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

  function abrir(sala: SalaInput) {
    const h = sala.id ? valores.hora[sala.id] : undefined
    setCampos({ hora: h == null ? '' : String(h), mensal: '', desde: hoje })
    setEdit(sala)
  }

  function excluirMensal(id: string, rotulo: string) {
    if (!window.confirm(`Excluir o valor agendado de ${rotulo}?`)) return
    startTransition(async () => {
      const res = await excluirValorMensal(id)
      if (res.ok) toast.success('Valor excluído')
      else toast.error(res.error)
    })
  }

  function salvar(e: React.FormEvent) {
    e.preventDefault()
    if (!edit) return
    startTransition(async () => {
      const res = await salvarSala(edit)
      if (!res.ok) return void toast.error(res.error)
      const id = res.data
      let valor: { ok: boolean; error?: string } = { ok: true }
      if (edit.categoria === 'sublocatario') {
        const atual = valores.hora[id]
        const novo = campos.hora.trim() === '' ? null : Number(campos.hora)
        if (novo !== (atual ?? null)) valor = await salvarValorHora(id, novo)
      } else if (campos.mensal.trim() !== '') {
        valor = await salvarValorMensal(id, campos.desde, Number(campos.mensal))
      }
      if (!valor.ok) {
        setEdit({ ...edit, id })
        return void toast.error(`Sala salva, mas o valor não: ${valor.error}`)
      }
      toast.success('Sala salva')
      setEdit(null)
    })
  }

  const historico = edit?.id ? (valores.mensais[edit.id] ?? []) : []
  const valorDe = (s: Sala) => rotuloValorSala(s.categoria, valores.hora[s.id] ?? null, valorVigente(valores.mensais[s.id] ?? [], hoje))
  const acoes = (s: Sala, mobile = false) => (
    <>
      <Button
        variant="ghost"
        size="sm"
        className={mobile ? 'h-9 flex-1' : undefined}
        onClick={() => abrir({ id: s.id, nome: s.nome, capacidade: s.capacidade, descricao: s.descricao, cor: s.cor, categoria: s.categoria })}
      >
        Editar
      </Button>
      <Button variant="outline" size="sm" className={mobile ? 'h-9 flex-1' : undefined} disabled={pending} onClick={() => alternar(s)}>
        {s.ativa ? 'Desativar' : 'Reativar'}
      </Button>
    </>
  )

  return (
    <Card>
      <CardContent className="grid gap-3">
        <div className="flex justify-end">
          <Button className="max-md:h-9 max-md:w-full" onClick={() => abrir({ nome: '', capacidade: null, descricao: null, cor: CORES[salas.length % CORES.length], categoria: 'locatario' })}>
            Nova sala
          </Button>
        </div>
        {/* Celular: um cartão por sala, com as ações sempre visíveis. */}
        <ul className="grid gap-2 md:hidden">
          {salas.map((s) => (
            <li key={s.id} className="grid gap-2 rounded-lg border p-3 text-sm">
              <div className="flex items-start justify-between gap-2">
                <span className="flex min-w-0 items-center gap-2 font-medium">
                  <span className="size-2.5 shrink-0 rounded-full" style={{ background: s.cor }} aria-hidden />
                  <span className="truncate">{s.nome}</span>
                </span>
                {s.ativa ? <Badge>Ativa</Badge> : <Badge variant="secondary">Inativa</Badge>}
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-muted-foreground">
                <Badge variant={s.categoria === 'sublocatario' ? 'default' : 'outline'}>{ROTULO_CATEGORIA[s.categoria]}</Badge>
                <span className="tabular-nums">{valorDe(s)}</span>
                {s.capacidade != null && <span className="tabular-nums">{s.capacidade} pessoas</span>}
              </div>
              {s.descricao && <p className="line-clamp-2 text-muted-foreground">{s.descricao}</p>}
              <div className="flex gap-2">{acoes(s, true)}</div>
            </li>
          ))}
        </ul>
        <div className="hidden md:block">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Sala</TableHead>
              <TableHead>Categoria</TableHead>
              <TableHead className="text-right">Valor</TableHead>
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
                <TableCell className="text-right tabular-nums whitespace-nowrap">
                  {valorDe(s)}
                </TableCell>
                <TableCell className="text-right tabular-nums">{s.capacidade ?? '—'}</TableCell>
                <TableCell className="hidden max-w-xs truncate text-muted-foreground md:table-cell">{s.descricao}</TableCell>
                <TableCell>{s.ativa ? <Badge>Ativa</Badge> : <Badge variant="secondary">Inativa</Badge>}</TableCell>
                <TableCell className="space-x-1 text-right">{acoes(s)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        </div>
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
              {edit.categoria === 'sublocatario' ? (
                <div className="grid gap-2">
                  <Label htmlFor="valor-hora">Valor por hora (R$)</Label>
                  <Input
                    id="valor-hora"
                    type="number"
                    min={0}
                    step="0.01"
                    inputMode="decimal"
                    value={campos.hora}
                    onChange={(e) => setCampos({ ...campos, hora: e.target.value })}
                  />
                  <p className="text-xs text-muted-foreground">
                    Cada reserva guarda o valor do momento em que foi feita. Mudar aqui vale para as próximas reservas e remarcações.
                  </p>
                </div>
              ) : (
                <div className="grid gap-2">
                  <div className="grid gap-2 sm:grid-cols-2">
                    <div className="grid gap-2">
                      <Label htmlFor="valor-mensal">Valor mensal (R$)</Label>
                      <Input
                        id="valor-mensal"
                        type="number"
                        min={0}
                        step="0.01"
                        inputMode="decimal"
                        placeholder={historico.length ? 'Novo valor' : undefined}
                        value={campos.mensal}
                        onChange={(e) => setCampos({ ...campos, mensal: e.target.value })}
                      />
                    </div>
                    <div className="grid gap-2">
                      <Label htmlFor="valor-desde">Válido a partir de</Label>
                      <Input
                        id="valor-desde"
                        type="date"
                        min={historico.length ? hoje : undefined}
                        required={campos.mensal.trim() !== ''}
                        value={campos.desde}
                        onChange={(e) => setCampos({ ...campos, desde: e.target.value })}
                      />
                    </div>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {historico.length
                      ? 'Um reajuste vale a partir de hoje ou de uma data futura. Os meses anteriores continuam com o valor antigo.'
                      : 'O primeiro valor pode começar em uma data passada.'}
                  </p>
                  {historico.length > 0 && (
                    <div className="grid gap-1">
                      <span className="text-sm font-medium">Histórico de valores</span>
                      <ul className="grid gap-1 text-sm">
                        {historico.map((v) => (
                          <li key={v.id} className="flex items-center justify-between gap-2">
                            <span className="tabular-nums">
                              {formatMoeda(v.valor)} desde {v.vigente_desde.split('-').reverse().join('/')}
                            </span>
                            {v.vigente_desde > hoje ? (
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                disabled={pending}
                                onClick={() => excluirMensal(v.id, `${formatMoeda(v.valor)} desde ${v.vigente_desde.split('-').reverse().join('/')}`)}
                              >
                                Excluir
                              </Button>
                            ) : (
                              <span className="text-xs text-muted-foreground">{v.vigente_desde <= hoje && v === historico.find((x) => x.vigente_desde <= hoje) ? 'em vigor' : 'encerrado'}</span>
                            )}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}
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
