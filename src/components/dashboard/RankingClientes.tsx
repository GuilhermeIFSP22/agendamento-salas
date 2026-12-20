import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Vazio } from './ChartCard'

export type ClienteRanking = { cliente_id: string; nome: string; horas: number; reservas: number }

export function RankingClientes({ dados }: { dados: ClienteRanking[] }) {
  if (dados.length === 0) return <Vazio />
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="w-8">#</TableHead>
          <TableHead>Cliente</TableHead>
          <TableHead className="text-right">Horas</TableHead>
          <TableHead className="text-right">Reservas</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {dados.map((c, i) => (
          <TableRow key={c.cliente_id}>
            <TableCell className="text-muted-foreground">{i + 1}</TableCell>
            <TableCell className="font-medium">{c.nome}</TableCell>
            <TableCell className="text-right tabular-nums">
              {Number(c.horas).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}
            </TableCell>
            <TableCell className="text-right tabular-nums">{c.reservas}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}
