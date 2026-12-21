'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { agruparPorCategoria, ROTULO_CATEGORIA } from '@/lib/acesso/categoria'
import type { Sala } from '@/lib/types/domain'

type Props = {
  aberto: boolean
  titulo: string
  descricao?: string
  salas: Sala[]
  iniciais: string[]
  /** Aviso exibido acima dos botões (ex.: reservas futuras afetadas). */
  aviso?: string | null
  confirmar?: string
  pendente?: boolean
  onConfirmar: (ids: string[]) => void
  onClose: () => void
}

export function SalasLiberadasDialog(props: Props) {
  return (
    <Dialog open={props.aberto} onOpenChange={(o) => !o && props.onClose()}>
      <DialogContent>{props.aberto && <Conteudo key={props.iniciais.join()} {...props} />}</DialogContent>
    </Dialog>
  )
}

function Conteudo(props: Props) {
  const [marcadas, setMarcadas] = useState<string[]>(props.iniciais)
  const grupos = agruparPorCategoria(props.salas)
  const todas = props.salas.length > 0 && marcadas.length === props.salas.length
  const algumas = marcadas.length > 0 && !todas

  const alternar = (id: string, on: boolean) =>
    setMarcadas((m) => (on ? [...new Set([...m, id])] : m.filter((x) => x !== id)))

  return (
    <div className="grid gap-4">
      <DialogHeader>
        <DialogTitle>{props.titulo}</DialogTitle>
        {props.descricao && <DialogDescription>{props.descricao}</DialogDescription>}
      </DialogHeader>

      <label className="flex items-center gap-2 border-b pb-3 text-sm font-medium">
        <Checkbox
          checked={todas}
          indeterminate={algumas}
          onCheckedChange={(on) => setMarcadas(on ? props.salas.map((s) => s.id) : [])}
        />
        Todas as salas
      </label>

      {(['sublocatario', 'locatario'] as const).map((cat) =>
        grupos[cat].length === 0 ? null : (
          <fieldset key={cat} className="grid gap-2">
            <legend className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {ROTULO_CATEGORIA[cat]}
            </legend>
            {grupos[cat].map((s) => (
              <label key={s.id} className="flex items-center gap-2 text-sm">
                <Checkbox checked={marcadas.includes(s.id)} onCheckedChange={(on) => alternar(s.id, on)} />
                <span className="inline-block size-2.5 rounded-full" style={{ background: s.cor }} aria-hidden />
                {s.nome}
              </label>
            ))}
          </fieldset>
        ),
      )}

      {props.aviso && <p className="rounded-md bg-amber-50 p-3 text-sm text-amber-900">{props.aviso}</p>}

      <DialogFooter>
        <Button type="button" variant="outline" onClick={props.onClose}>Cancelar</Button>
        <Button type="button" disabled={marcadas.length === 0 || props.pendente} onClick={() => props.onConfirmar(marcadas)}>
          {props.pendente ? 'Salvando…' : (props.confirmar ?? 'Salvar')}
        </Button>
      </DialogFooter>
    </div>
  )
}
