import { format, parseISO } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import { ROTULO_MOTIVO, type FalhaSerie } from '@/lib/series/motivos'

/** Datas de uma série que ficaram de fora, com o motivo em português. */
export function FalhasSerieLista({ falhas }: { falhas: FalhaSerie[] }) {
  return (
    <ul className="grid max-h-64 gap-1.5 overflow-y-auto text-sm">
      {falhas.map((f) => (
        <li key={`${f.data}-${f.motivo}`} className="flex items-center justify-between gap-3 rounded-md border px-3 py-1.5">
          <span className="font-medium tabular-nums">{format(parseISO(f.data), 'EEE, dd/MM/yyyy', { locale: ptBR })}</span>
          <span className="text-muted-foreground">{ROTULO_MOTIVO[f.motivo]}</span>
        </li>
      ))}
    </ul>
  )
}
