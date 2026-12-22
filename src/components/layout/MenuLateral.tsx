'use client'

import { PanelLeftCloseIcon, PanelLeftOpenIcon } from 'lucide-react'
import { NavLinks, type LinkNav } from './NavLinks'
import { Marca } from './Marca'
import { usePreferencia } from '@/lib/use-preferencia'
import { cn } from '@/lib/utils'

/** Menu lateral fixo do computador (≥ 768px), recolhível para só ícones. */
export function MenuLateral(props: {
  links: LinkNav[]
  usuario: string
  /** Sino de aprovações (ou outro atalho) no topo do menu. */
  topo?: React.ReactNode
  /** Rodapé: perfis de demonstração, sair. */
  children?: React.ReactNode
}) {
  const [recolhido, setRecolhido] = usePreferencia('menu-lateral-recolhido')
  return (
    <aside
      className={cn(
        'sticky top-0 hidden h-dvh shrink-0 flex-col border-r bg-sidebar transition-[width] duration-200 md:flex',
        recolhido ? 'w-[4.25rem]' : 'w-60',
      )}
    >
      <div className={cn('flex h-16 items-center gap-2 border-b px-3', recolhido && 'justify-center px-0')}>
        {recolhido ? (
          // eslint-disable-next-line @next/next/no-img-element -- SVG estático
          <img src="/marca/pulsare-simbolo.svg" alt="Núcleo Pulsare" className="size-8" />
        ) : (
          <Marca />
        )}
      </div>

      <div className="flex flex-1 flex-col gap-3 overflow-y-auto p-3">
        <NavLinks links={props.links} vertical recolhido={recolhido} />
        {props.topo && <div className={cn('flex', recolhido ? 'justify-center' : 'px-1')}>{props.topo}</div>}
      </div>

      <div className="grid gap-2 border-t p-3">
        {!recolhido && (
          <>
            <p className="truncate px-1 text-xs text-muted-foreground" title={props.usuario}>
              {props.usuario}
            </p>
            {props.children}
          </>
        )}
        <button
          type="button"
          onClick={() => setRecolhido(!recolhido)}
          className={cn(
            'flex items-center gap-2 rounded-full px-3 py-2 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground',
            recolhido && 'justify-center px-0',
          )}
          aria-label={recolhido ? 'Expandir menu' : 'Recolher menu'}
          title={recolhido ? 'Expandir menu' : 'Recolher menu'}
        >
          {recolhido ? <PanelLeftOpenIcon className="size-4" /> : <PanelLeftCloseIcon className="size-4" />}
          {!recolhido && 'Recolher menu'}
        </button>
      </div>
    </aside>
  )
}
