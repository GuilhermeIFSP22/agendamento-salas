'use client'

import { useState, useTransition } from 'react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { NativeSelect } from '@/components/ui/native-select'
import { ReservasAfetadasDialog } from './ReservasAfetadasDialog'
import { criarFechamento, salvarHorario } from '@/app/(app)/admin/salas/actions'
import { removerFechamento, salvarGranularidade } from '@/app/(app)/admin/horarios/actions'
import type { ReservaAfetada } from '@/lib/admin/guard'
import type { Fechamento, HorarioVersao, Horarios } from '@/lib/types/domain'

const DIAS: { k: keyof Horarios; nome: string }[] = [
  { k: '1', nome: 'Segunda' }, { k: '2', nome: 'Terça' }, { k: '3', nome: 'Quarta' }, { k: '4', nome: 'Quinta' },
  { k: '5', nome: 'Sexta' }, { k: '6', nome: 'Sábado' }, { k: '0', nome: 'Domingo' },
]
const HORAS = Array.from({ length: 48 }, (_, i) => `${String(Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`)
const br = (d: string) => d.split('-').reverse().join('/')

function resumo(h: Horarios): string {
  return DIAS.map((d) => {
    const f = h[d.k]
    return `${d.nome.slice(0, 3)} ${f ? `${f[0]}–${f[1]}` : 'fechado'}`
  }).join(' · ')
}

export function HorariosAdmin(props: { hoje: string; versoes: HorarioVersao[]; fechamentos: Fechamento[]; granularidade: number }) {
  const vigente = props.versoes.find((v) => v.vigente_desde <= props.hoje)
  const [rascunho, setRascunho] = useState<Horarios>(() => ({ ...(vigente?.horarios ?? {}) }))
  const [desde, setDesde] = useState(props.hoje)
  const [fData, setFData] = useState('')
  const [fMotivo, setFMotivo] = useState('')
  const [afetadas, setAfetadas] = useState<ReservaAfetada[] | null>(null)
  const [pending, startTransition] = useTransition()

  const tratar = (res: { ok: boolean; error?: string; afetadas?: ReservaAfetada[] }, ok: string) => {
    if (res.ok) toast.success(ok)
    else if (res.afetadas) setAfetadas(res.afetadas)
    else toast.error(res.error)
    return res.ok
  }

  function salvar() {
    const invalido = DIAS.find((d) => {
      const f = rascunho[d.k]
      return f && f[0] >= f[1]
    })
    if (invalido) return void toast.error(`${invalido.nome}: a abertura deve ser antes do fechamento.`)
    const completo = Object.fromEntries(DIAS.map((d) => [d.k, rascunho[d.k] ?? null]))
    startTransition(async () => {
      tratar(await salvarHorario(desde, completo), `Horário salvo, válido a partir de ${br(desde)}`)
    })
  }

  function addFechamento(e: React.FormEvent) {
    e.preventDefault()
    startTransition(async () => {
      if (tratar(await criarFechamento(fData, fMotivo), 'Fechamento cadastrado')) {
        setFData('')
        setFMotivo('')
      }
    })
  }

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>Horário de funcionamento</CardTitle>
          <CardDescription>Vale para todas as salas. Mudanças criam uma nova versão e não alteram o passado.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3">
          {DIAS.map((d) => {
            const f = rascunho[d.k]
            return (
              <div key={d.k} className="grid grid-cols-[6rem_auto_1fr_1fr] items-center gap-2 text-sm">
                <span>{d.nome}</span>
                <label className="flex items-center gap-1.5">
                  <Checkbox
                    checked={!!f}
                    onCheckedChange={(c) => setRascunho({ ...rascunho, [d.k]: c ? ['08:00', '18:00'] : null })}
                  />
                  Aberto
                </label>
                <NativeSelect disabled={!f} value={f?.[0] ?? ''} aria-label={`${d.nome} abre`} onChange={(e) => setRascunho({ ...rascunho, [d.k]: [e.target.value, f![1]] })}>
                  {!f && <option value="">—</option>}
                  {HORAS.map((h) => <option key={h}>{h}</option>)}
                </NativeSelect>
                <NativeSelect disabled={!f} value={f?.[1] ?? ''} aria-label={`${d.nome} fecha`} onChange={(e) => setRascunho({ ...rascunho, [d.k]: [f![0], e.target.value] })}>
                  {!f && <option value="">—</option>}
                  {HORAS.slice(1).map((h) => <option key={h}>{h}</option>)}
                </NativeSelect>
              </div>
            )
          })}
          <div className="flex flex-wrap items-end gap-2 pt-2">
            <div className="grid gap-1">
              <Label htmlFor="desde">Válido a partir de</Label>
              <Input id="desde" type="date" min={props.hoje} value={desde} onChange={(e) => setDesde(e.target.value)} className="w-44" />
            </div>
            <Button onClick={salvar} disabled={pending || !desde}>Salvar horário</Button>
          </div>

          <div className="grid gap-1.5 border-t pt-3">
            <p className="text-sm font-medium">Versões</p>
            {props.versoes.map((v) => (
              <div key={v.id} className="text-xs">
                <span className="font-medium">desde {br(v.vigente_desde)}</span>{' '}
                {v.id === vigente?.id && <Badge className="ml-1">vigente</Badge>}
                {v.vigente_desde > props.hoje && <Badge variant="secondary" className="ml-1">agendada</Badge>}
                <p className="text-muted-foreground">{resumo(v.horarios)}</p>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <div className="grid content-start gap-4">
        <Card>
          <CardHeader>
            <CardTitle>Dias de fechamento</CardTitle>
            <CardDescription>Feriados e dias sem funcionamento: não aceitam reservas e não contam na ocupação.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3">
            <form onSubmit={addFechamento} className="flex flex-wrap items-end gap-2">
              <div className="grid gap-1">
                <Label htmlFor="fdata">Data</Label>
                <Input id="fdata" type="date" required value={fData} onChange={(e) => setFData(e.target.value)} className="w-44" />
              </div>
              <div className="grid flex-1 gap-1">
                <Label htmlFor="fmotivo">Motivo</Label>
                <Input id="fmotivo" placeholder="Ex.: Feriado" value={fMotivo} onChange={(e) => setFMotivo(e.target.value)} />
              </div>
              <Button type="submit" disabled={pending}>Adicionar</Button>
            </form>
            <ul className="grid gap-1 text-sm">
              {props.fechamentos.map((f) => (
                <li key={f.id} className="flex items-center justify-between rounded-md border px-3 py-1.5">
                  <span>
                    <span className="font-medium tabular-nums">{br(f.data)}</span>{' '}
                    <span className="text-muted-foreground">{f.motivo}</span>
                  </span>
                  <Button
                    variant="ghost"
                    size="xs"
                    disabled={pending}
                    onClick={() => startTransition(async () => void tratar(await removerFechamento(f.id), 'Fechamento removido'))}
                  >
                    Remover
                  </Button>
                </li>
              ))}
              {props.fechamentos.length === 0 && <li className="text-muted-foreground">Nenhum fechamento cadastrado.</li>}
            </ul>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Intervalo da agenda</CardTitle>
            <CardDescription>Reservas começam e terminam em múltiplos deste intervalo.</CardDescription>
          </CardHeader>
          <CardContent>
            <NativeSelect
              className="w-40"
              defaultValue={props.granularidade}
              onChange={(e) => startTransition(async () => void tratar(await salvarGranularidade(Number(e.target.value)), 'Intervalo atualizado'))}
            >
              <option value={15}>15 minutos</option>
              <option value={30}>30 minutos</option>
              <option value={60}>60 minutos</option>
            </NativeSelect>
          </CardContent>
        </Card>
      </div>
      <ReservasAfetadasDialog afetadas={afetadas} onClose={() => setAfetadas(null)} />
    </div>
  )
}
