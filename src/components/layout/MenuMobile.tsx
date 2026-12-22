'use client'

import { useState } from 'react'
import { MenuIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet'
import { NavLinks } from './NavLinks'
import { Marca } from './Marca'

/** Menu lateral do celular: navegação + rodapé (usuário, perfis de demonstração, sair). */
export function MenuMobile(props: {
  links: { href: string; label: string }[]
  usuario: string
  children?: React.ReactNode
}) {
  const [aberto, setAberto] = useState(false)
  return (
    <Sheet open={aberto} onOpenChange={setAberto}>
      <SheetTrigger render={<Button variant="ghost" size="icon" className="md:hidden" aria-label="Abrir menu" />}>
        <MenuIcon className="size-5" />
      </SheetTrigger>
      <SheetContent side="left" className="w-72 gap-0 p-0">
        <SheetHeader className="border-b p-4">
          <SheetTitle>
            <Marca compacta />
          </SheetTitle>
          <p className="text-sm text-muted-foreground">{props.usuario}</p>
        </SheetHeader>
        <div className="flex flex-1 flex-col gap-4 overflow-y-auto p-3">
          <NavLinks links={props.links} vertical onNavigate={() => setAberto(false)} />
          {props.children && <div className="mt-auto grid gap-2 border-t pt-3">{props.children}</div>}
        </div>
      </SheetContent>
    </Sheet>
  )
}
