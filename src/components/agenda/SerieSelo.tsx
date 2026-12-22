'use client'

import { useEffect, useState } from 'react'
import { RepeatIcon } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { createBrowserClient } from '@/lib/supabase/client'
import type { Frequencia } from '@/lib/types/domain'

const ROTULO: Record<Frequencia, string> = {
  diaria: 'Série diária',
  semanal: 'Série semanal',
  quinzenal: 'Série quinzenal',
  mensal: 'Série mensal',
  anual: 'Série anual',
  personalizada: 'Série personalizada',
}

/** Selo "Série semanal · sessão 3" de uma reserva que faz parte de uma série. */
export function SerieSelo({ serieId, ordem }: { serieId: string; ordem: number | null | undefined }) {
  const [frequencia, setFrequencia] = useState<Frequencia | null>(null)
  useEffect(() => {
    let vivo = true
    createBrowserClient()
      .from('series')
      .select('frequencia')
      .eq('id', serieId)
      .maybeSingle()
      .then(({ data }) => {
        if (vivo && data) setFrequencia(data.frequencia as Frequencia)
      })
    return () => {
      vivo = false
    }
  }, [serieId])
  return (
    <Badge variant="outline" className="gap-1">
      <RepeatIcon className="size-3" />
      {frequencia ? ROTULO[frequencia] : 'Série'}
      {ordem ? ` · sessão ${ordem}` : ''}
    </Badge>
  )
}
