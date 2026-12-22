'use client'

import { useTransition } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { Button } from '@/components/ui/button'
import { PRESETS, type Filtros as F, type Preset } from '@/lib/dashboard/periodos'
import type { Sala } from '@/lib/types/domain'
import { cn } from '@/lib/utils'
import { selecionarSala } from '@/lib/filtros'

/** Filtros globais numa linha acima dos gráficos: período e salas (estado na URL). */
export function Filtros({ filtros, salas }: { filtros: F; salas: Pick<Sala, 'id' | 'nome' | 'cor'>[] }) {
  const router = useRouter()
  const pathname = usePathname()
  const [pending, startTransition] = useTransition()

  function aplicar(next: Partial<F>) {
    const f = { ...filtros, ...next }
    const qs = new URLSearchParams({ preset: f.preset })
    if (f.preset === 'custom') {
      qs.set('de', f.de)
      qs.set('ate', f.ate)
    }
    if (f.salas && f.salas.length && f.salas.length < salas.length) qs.set('salas', f.salas.join(','))
    startTransition(() => router.push(`${pathname}?${qs.toString()}`))
  }

  const selecionadas = filtros.salas ?? salas.map((s) => s.id)
  const todas = salas.map((s) => s.id)
  const filtrada = selecionadas.length < todas.length
  function filtrarSala(id: string) {
    const novo = selecionarSala(selecionadas, todas, id)
    aplicar({ salas: novo.length < todas.length ? novo : null })
  }

  return (
    <div className={cn('flex flex-wrap items-center gap-2 transition-opacity', pending && 'opacity-60')}>
      <NativeSelect
        aria-label="Período"
        className="max-sm:h-9 max-sm:w-full sm:w-44"
        value={filtros.preset}
        onChange={(e) => aplicar({ preset: e.target.value as Preset })}
      >
        {PRESETS.map((p) => (
          <option key={p.value} value={p.value}>
            {p.label}
          </option>
        ))}
      </NativeSelect>
      {filtros.preset === 'custom' ? (
        <>
          <Input type="date" aria-label="De" className="max-sm:h-9 max-sm:min-w-0 max-sm:flex-1 sm:w-40" defaultValue={filtros.de} onBlur={(e) => aplicar({ de: e.target.value })} />
          <span className="text-sm text-muted-foreground">até</span>
          <Input type="date" aria-label="Até" className="max-sm:h-9 max-sm:min-w-0 max-sm:flex-1 sm:w-40" defaultValue={filtros.ate} onBlur={(e) => aplicar({ ate: e.target.value })} />
        </>
      ) : (
        <span className="text-sm text-muted-foreground tabular-nums">
          {filtros.de.split('-').reverse().join('/')} – {filtros.ate.split('-').reverse().join('/')}
        </span>
      )}
      <div className="flex flex-wrap gap-1.5 md:ml-auto">
        {salas.map((s) => {
          const on = selecionadas.includes(s.id)
          return (
            <button
              key={s.id}
              type="button"
              aria-pressed={filtrada && on}
              onClick={() => filtrarSala(s.id)}
              title={on && filtrada ? 'Clique para mostrar todas as salas' : `Mostrar só ${s.nome}`}
              className={cn(
                'flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors hover:bg-muted md:py-1',
                filtrada && on && 'border-foreground bg-background shadow-sm ring-1 ring-foreground',
                filtrada && !on && 'text-muted-foreground opacity-60',
                !filtrada && 'bg-background shadow-sm',
              )}
            >
              <span className="size-2.5 rounded-full" style={{ background: s.cor }} />
              {s.nome}
            </button>
          )
        })}
        {filtros.salas && (
          <Button variant="ghost" size="xs" onClick={() => aplicar({ salas: null })}>
            Todas
          </Button>
        )}
      </div>
    </div>
  )
}
