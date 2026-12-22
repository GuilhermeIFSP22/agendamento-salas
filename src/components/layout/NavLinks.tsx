'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { cn } from '@/lib/utils'

export function NavLinks({
  links,
  vertical = false,
  onNavigate,
  className,
}: {
  links: { href: string; label: string }[]
  /** Lista em coluna (menu lateral do celular). */
  vertical?: boolean
  onNavigate?: () => void
  className?: string
}) {
  const pathname = usePathname()
  return (
    <nav className={cn(vertical ? 'grid gap-1' : 'flex items-center gap-1', className)}>
      {links.map((l) => {
        const ativo = pathname === l.href || pathname.startsWith(`${l.href}/`)
        return (
          <Link
            key={l.href}
            href={l.href}
            onClick={onNavigate}
            aria-current={ativo ? 'page' : undefined}
            className={cn(
              'rounded-md font-medium transition-colors',
              vertical ? 'px-3 py-2.5 text-base' : 'px-3 py-1.5 text-sm',
              ativo ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground',
            )}
          >
            {l.label}
          </Link>
        )
      })}
    </nav>
  )
}
