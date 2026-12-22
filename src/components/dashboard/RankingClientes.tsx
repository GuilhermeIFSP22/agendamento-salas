import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { formatMoeda } from '@/lib/dashboard/periodos'
import { Vazio } from './ChartCard'

export type ClienteRanking = { cliente_id: string; nome: string; horas: number; reservas: number; valor: number }

export function RankingClientes({ dados }: { dados: ClienteRanking[] }) {
  if (dados.length === 0) return <Vazio />
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="w-8">#</TableHead>
          <TableHead>Cliente</TableHead>
          <TableHead className="text-right">Horas</TableHead>
          <TableHead className="hidden text-right sm:table-cell">Reservas</TableHead>
          <TableHead className="text-right">Valor</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {dados.map((c, i) => (
          <TableRow key={c.cliente_id}>
            <TableCell className="text-muted-foreground">{i + 1}</TableCell>
            <TableCell className="max-w-[10rem] truncate font-medium sm:max-w-none" title={c.nome}>{c.nome}</TableCell>
            <TableCell className="text-right tabular-nums">
              {Number(c.horas).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}
            </TableCell>
            <TableCell className="hidden text-right tabular-nums sm:table-cell">{c.reservas}</TableCell>
            <TableCell className="text-right tabular-nums whitespace-nowrap">{formatMoeda(Number(c.valor))}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}
