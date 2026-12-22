import { cn } from '@/lib/utils'

/** Marca do Núcleo Pulsare (símbolo oficial + nome) e o nome do sistema. */
export function Marca({ className, compacta = false }: { className?: string; compacta?: boolean }) {
  return (
    <span className={cn('flex items-center gap-2 leading-none', className)}>
      {/* eslint-disable-next-line @next/next/no-img-element -- SVG estático pequeno */}
      <img src="/marca/pulsare-simbolo.svg" alt="" aria-hidden className="size-7 shrink-0" />
      <span className="font-heading text-[0.95rem] font-bold tracking-tight text-[#331b0c]">Núcleo Pulsare</span>
      {!compacta && <span className="hidden text-xs font-medium text-muted-foreground sm:inline">· Salas</span>}
    </span>
  )
}
