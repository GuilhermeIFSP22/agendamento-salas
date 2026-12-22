import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { cn } from '@/lib/utils'

export function ChartCard(props: { titulo: string; descricao?: string; children: React.ReactNode; className?: string }) {
  return (
    <Card className={cn('min-w-0', props.className)}>
      <CardHeader>
        <CardTitle>{props.titulo}</CardTitle>
        {props.descricao && <CardDescription>{props.descricao}</CardDescription>}
      </CardHeader>
      <CardContent>{props.children}</CardContent>
    </Card>
  )
}

export function Vazio() {
  return <p className="py-8 text-center text-sm text-muted-foreground">Sem reservas no período.</p>
}
