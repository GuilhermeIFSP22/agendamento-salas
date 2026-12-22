import { requireProfile } from '@/lib/auth/session'
import { createServerClient } from '@/lib/supabase/server'
import { Agenda } from '@/components/agenda/Agenda'
import type { Cliente, HorarioVersao, Sala } from '@/lib/types/domain'

export const metadata = { title: 'Agenda · Núcleo Pulsare' }

export default async function AgendaPage(props: PageProps<'/agenda'>) {
  const sp = await props.searchParams
  const dataParam = typeof sp.data === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(sp.data) ? sp.data : null
  const profile = await requireProfile()
  const supabase = await createServerClient()
  const [salas, clientes, horarios, fechamentos, config] = await Promise.all([
    supabase.from('salas').select('id, nome, capacidade, descricao, cor, categoria, ativa, ativa_desde, desativada_em').order('nome'),
    supabase.from('clientes').select('id, nome, documento, email, telefone').order('nome'),
    supabase.from('horarios_funcionamento').select('id, vigente_desde, horarios').order('vigente_desde'),
    supabase.from('fechamentos').select('data'),
    supabase.from('configuracoes').select('granularidade_min').eq('id', 1).maybeSingle(),
  ])

  return (
    <Agenda
      profile={{ id: profile.id, role: profile.role, cliente_id: profile.cliente_id }}
      salas={(salas.data ?? []) as Sala[]}
      clientes={(clientes.data ?? []) as Cliente[]}
      horarios={(horarios.data ?? []) as HorarioVersao[]}
      fechamentos={(fechamentos.data ?? []).map((f) => f.data as string)}
      granularidade={config.data?.granularidade_min ?? 30}
      dataInicial={dataParam}
    />
  )
}
