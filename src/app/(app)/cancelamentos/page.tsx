import { requireProfile } from '@/lib/auth/session'
import { createServerClient } from '@/lib/supabase/server'
import { PEDIDO_CAMPOS, type PedidoComReserva } from '@/lib/cancelamentos/regras'
import { ListaPedidos, type SalaResumo } from '@/components/cancelamentos/ListaPedidos'

export const metadata = { title: 'Cancelamentos · Núcleo Pulsare' }

export default async function CancelamentosPage() {
  const profile = await requireProfile()
  const profissional = profile.role === 'profissional'
  const supabase = await createServerClient()

  // Abrir a aba conta como "visto": as decisões saem do sino do profissional.
  if (profissional) await supabase.rpc('marcar_cancelamentos_vistos')

  const [pedidos, salas, clientes] = await Promise.all([
    supabase
      .from('cancelamentos_solicitados')
      .select(`${PEDIDO_CAMPOS}, reserva:reservas(inicio, fim, sala_id, titulo)`)
      .order('created_at', { ascending: false })
      .limit(200),
    supabase.from('salas').select('id, nome, cor, categoria'),
    profissional ? Promise.resolve({ data: [] }) : supabase.from('clientes').select('id, nome'),
  ])

  return (
    <div className="grid max-w-3xl gap-4">
      <div className="grid gap-1">
        <h1 className="text-lg font-semibold md:text-xl">{profissional ? 'Meus cancelamentos' : 'Pedidos de cancelamento'}</h1>
        <p className="text-sm text-muted-foreground">
          {profissional
            ? 'Cancelamentos pedidos com menos de 24h de antecedência precisam da aprovação da secretária ou do administrador. Acompanhe aqui o andamento.'
            : 'Pedidos de cancelamento feitos por profissionais com menos de 24h de antecedência. Até a decisão, a reserva continua valendo.'}
        </p>
      </div>
      {pedidos.error && (
        <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">Não foi possível carregar os pedidos.</p>
      )}
      <ListaPedidos
        pedidos={((pedidos.data ?? []) as unknown as PedidoComReserva[]).filter((p) => p.reserva)}
        salas={(salas.data ?? []) as SalaResumo[]}
        clientes={(clientes.data ?? []) as { id: string; nome: string }[]}
        role={profile.role}
      />
    </div>
  )
}
