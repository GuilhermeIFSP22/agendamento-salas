import { format } from 'date-fns'
import { toZonedTime } from 'date-fns-tz'
import { createServerClient } from '@/lib/supabase/server'
import { TZ } from '@/lib/reservas/calendar'
import { SalasAdmin, type ValoresSalas } from '@/components/admin/SalasAdmin'
import type { Sala } from '@/lib/types/domain'

export const metadata = { title: 'Salas · Administração' }

export default async function SalasPage() {
  const supabase = await createServerClient()
  const [{ data }, { data: hora }, { data: mensais }] = await Promise.all([
    supabase
      .from('salas')
      .select('id, nome, capacidade, descricao, cor, categoria, ativa, ativa_desde, desativada_em')
      .order('nome'),
    supabase.from('salas_valor_hora').select('sala_id, valor'),
    supabase.from('salas_valores_mensais').select('id, sala_id, vigente_desde, valor').order('vigente_desde', { ascending: false }),
  ])
  const valores: ValoresSalas = { hora: {}, mensais: {} }
  for (const h of hora ?? []) valores.hora[h.sala_id] = Number(h.valor)
  for (const m of mensais ?? []) {
    ;(valores.mensais[m.sala_id] ??= []).push({ id: m.id, vigente_desde: m.vigente_desde, valor: Number(m.valor) })
  }
  return <SalasAdmin salas={(data ?? []) as Sala[]} valores={valores} hoje={format(toZonedTime(new Date(), TZ), 'yyyy-MM-dd')} />
}
