'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { CalendarDaysIcon, CalendarXIcon, ChartColumnIcon, SettingsIcon, type LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'

export type IconeNav = 'agenda' | 'cancelamentos' | 'dashboard' | 'admin'
export type LinkNav = { href: string; label: string; icone?: IconeNav }

const ICONES: Record<IconeNav, LucideIcon> = {
  agenda: CalendarDaysIcon,
  cancelamentos: CalendarXIcon,
  dashboard: ChartColumnIcon,
  admin: SettingsIcon,
}

export function NavLinks({
  links,
  vertical = false,
  recolhido = false,
  onNavigate,
  className,
}: {
  links: LinkNav[]
  /** Lista em coluna (menus laterais). */
  vertical?: boolean
  /** Só os ícones (menu lateral recolhido no computador). */
  recolhido?: boolean
  onNavigate?: () => void
  className?: string
}) {
  const pathname = usePathname()
  return (
    <nav className={cn(vertical ? 'grid gap-1' : 'flex items-center gap-1', className)}>
      {links.map((l) => {
        const ativo = pathname === l.href || pathname.startsWith(`${l.href}/`) || (l.icone === 'admin' && pathname.startsWith('/admin'))
        const Icone = l.icone ? ICONES[l.icone] : null
        return (
          <Link
            key={l.href}
            href={l.href}
            onClick={onNavigate}
            aria-current={ativo ? 'page' : undefined}
            aria-label={recolhido ? l.label : undefined}
            title={recolhido ? l.label : undefined}
            className={cn(
              'flex items-center gap-3 rounded-full font-medium transition-colors',
              vertical ? 'px-3 py-2.5 text-[0.95rem]' : 'px-3 py-1.5 text-sm',
              recolhido && 'justify-center px-0',
              ativo ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground',
            )}
          >
            {Icone && vertical && <Icone className="size-[1.15rem] shrink-0" aria-hidden />}
            {!recolhido && <span className="truncate">{l.label}</span>}
          </Link>
        )
      })}
    </nav>
  )
}
