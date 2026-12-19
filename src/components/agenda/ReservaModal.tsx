'use client'

import { useMemo, useState, useTransition } from 'react'
import { format } from 'date-fns'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { NativeSelect } from '@/components/ui/native-select'
import { Textarea } from '@/components/ui/textarea'
import { ClienteCombobox } from './ClienteCombobox'
import { atualizarReserva, criarReserva } from '@/app/(app)/agenda/actions'
import { fromSaoPauloDate } from '@/lib/reservas/calendar'
import type { Cliente, Reserva, Sala } from '@/lib/types/domain'

export type ReservaDraft = {
  id?: string
  sala_id: string
  inicio: Date // hora da grade (São Paulo)
  fim: Date
  titulo: string
  cliente_id: string | null
  observacoes: string | null
}

function horarios(granularidade: number): string[] {
  const out: string[] = []
  for (let m = 0; m <= 24 * 60 - granularidade; m += granularidade) {
    out.push(`${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`)
  }
  return out
}

export function ReservaModal(props: {
  draft: ReservaDraft | null
  onClose: () => void
  salas: Sala[]
  clientes: Cliente[]
  granularidade: number
  onClienteCriado: (c: Cliente) => void
  onSaved: (r: Reserva) => void
}) {
  const { draft } = props
  return (
    <Dialog open={!!draft} onOpenChange={(o) => !o && props.onClose()}>
      <DialogContent className="sm:max-w-lg">
        {draft && <Formulario key={draft.id ?? draft.inicio.toISOString()} {...props} draft={draft} />}
      </DialogContent>
    </Dialog>
  )
}

function Formulario(props: Parameters<typeof ReservaModal>[0] & { draft: ReservaDraft }) {
  const { draft } = props
  const [salaId, setSalaId] = useState(draft.sala_id)
  const [data, setData] = useState(format(draft.inicio, 'yyyy-MM-dd'))
  const [inicio, setInicio] = useState(format(draft.inicio, 'HH:mm'))
  const [fim, setFim] = useState(format(draft.fim, 'HH:mm'))
  const [titulo, setTitulo] = useState(draft.titulo)
  const [clienteId, setClienteId] = useState<string | null>(draft.cliente_id)
  const [obs, setObs] = useState(draft.observacoes ?? '')
  const [erro, setErro] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const opcoes = useMemo(() => horarios(props.granularidade), [props.granularidade])
  const opcoesFim = useMemo(() => opcoes.filter((h) => h > inicio), [opcoes, inicio])

  function salvar(e: React.FormEvent) {
    e.preventDefault()
    setErro(null)
    const input = {
      sala_id: salaId,
      cliente_id: clienteId,
      titulo,
      observacoes: obs.trim() ? obs : null,
      inicio: fromSaoPauloDate(new Date(`${data}T${inicio}:00`)),
      fim: fromSaoPauloDate(new Date(`${data}T${fim}:00`)),
    }
    startTransition(async () => {
      const res = draft.id ? await atualizarReserva(draft.id, input) : await criarReserva(input)
      if (!res.ok) {
        setErro(res.error)
        return
      }
      toast.success(draft.id ? 'Reserva atualizada' : 'Reserva criada')
      props.onSaved(res.data)
      props.onClose()
    })
  }

  return (
    <form onSubmit={salvar} className="grid gap-4">
      <DialogHeader>
        <DialogTitle>{draft.id ? 'Editar reserva' : 'Nova reserva'}</DialogTitle>
      </DialogHeader>

      <div className="grid gap-2">
        <Label htmlFor="titulo">Título</Label>
        <Input id="titulo" autoFocus required maxLength={120} value={titulo} onChange={(e) => setTitulo(e.target.value)} placeholder="Ex.: Reunião com cliente" />
      </div>

      <div className="grid gap-2">
        <Label htmlFor="sala">Sala</Label>
        <NativeSelect id="sala" value={salaId} onChange={(e) => setSalaId(e.target.value)}>
          {props.salas.map((s) => (
            <option key={s.id} value={s.id}>
              {s.nome}
              {s.capacidade ? ` (${s.capacidade} pessoas)` : ''}
            </option>
          ))}
        </NativeSelect>
      </div>

      <div className="grid grid-cols-3 gap-3">
        <div className="grid gap-2">
          <Label htmlFor="data">Data</Label>
          <Input id="data" type="date" required value={data} onChange={(e) => setData(e.target.value)} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="inicio">Início</Label>
          <NativeSelect
            id="inicio"
            value={inicio}
            onChange={(e) => {
              const v = e.target.value
              setInicio(v)
              if (fim <= v) setFim(opcoes[opcoes.indexOf(v) + 1] ?? v)
            }}
          >
            {opcoes.map((h) => (
              <option key={h}>{h}</option>
            ))}
          </NativeSelect>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="fim">Fim</Label>
          <NativeSelect id="fim" value={fim} onChange={(e) => setFim(e.target.value)}>
            {opcoesFim.map((h) => (
              <option key={h}>{h}</option>
            ))}
          </NativeSelect>
        </div>
      </div>

      <div className="grid gap-2">
        <Label>Cliente</Label>
        <ClienteCombobox clientes={props.clientes} value={clienteId} onChange={setClienteId} onCreated={props.onClienteCriado} />
      </div>

      <div className="grid gap-2">
        <Label htmlFor="obs">Observações</Label>
        <Textarea id="obs" rows={3} maxLength={1000} value={obs} onChange={(e) => setObs(e.target.value)} />
      </div>

      {erro && <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{erro}</p>}

      <DialogFooter>
        <Button type="button" variant="outline" onClick={props.onClose}>
          Cancelar
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? 'Salvando…' : 'Salvar'}
        </Button>
      </DialogFooter>
    </form>
  )
}
