import { cn } from '@/lib/utils'

/** Marca do Núcleo Pulsare (texto) + nome do sistema. */
export function Marca({ className, compacta = false }: { className?: string; compacta?: boolean }) {
  return (
    <span className={cn('flex items-center gap-2 leading-none', className)}>
      <span className="size-2.5 shrink-0 rounded-full" style={{ background: 'var(--marca)' }} aria-hidden />
      <span className="font-heading text-[0.95rem] font-bold tracking-tight text-[#331b0c]">Núcleo Pulsare</span>
      {!compacta && <span className="hidden text-xs font-medium text-muted-foreground sm:inline">· Salas</span>}
    </span>
  )
}
