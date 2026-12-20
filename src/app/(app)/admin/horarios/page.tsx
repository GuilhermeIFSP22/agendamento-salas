import { format } from 'date-fns'
import { toZonedTime } from 'date-fns-tz'
import { createServerClient } from '@/lib/supabase/server'
import { HorariosAdmin } from '@/components/admin/HorariosAdmin'
import { TZ } from '@/lib/reservas/calendar'
import type { Fechamento, HorarioVersao } from '@/lib/types/domain'

export const metadata = { title: 'Horários · Administração' }

export default async function HorariosPage() {
  const supabase = await createServerClient()
  const [versoes, fechamentos, config] = await Promise.all([
    supabase.from('horarios_funcionamento').select('id, vigente_desde, horarios').order('vigente_desde', { ascending: false }),
    supabase.from('fechamentos').select('id, data, motivo').order('data', { ascending: false }),
    supabase.from('configuracoes').select('granularidade_min').eq('id', 1).maybeSingle(),
  ])
  return (
    <HorariosAdmin
      hoje={format(toZonedTime(new Date(), TZ), 'yyyy-MM-dd')}
      versoes={(versoes.data ?? []) as HorarioVersao[]}
      fechamentos={(fechamentos.data ?? []) as Fechamento[]}
      granularidade={config.data?.granularidade_min ?? 30}
    />
  )
}
