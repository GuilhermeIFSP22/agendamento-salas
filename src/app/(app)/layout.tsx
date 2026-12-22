import Link from 'next/link'
import { requireProfile } from '@/lib/auth/session'
import { ROTULO_PERFIL } from '@/lib/auth/access'
import { isDemoMode, outrosPerfis } from '@/lib/demo'
import type { LinkNav } from '@/components/layout/NavLinks'
import { MenuLateral } from '@/components/layout/MenuLateral'
import { MenuMobile } from '@/components/layout/MenuMobile'
import { Marca } from '@/components/layout/Marca'
import { SinoAprovacoes } from '@/components/cancelamentos/Sino'
import { Button } from '@/components/ui/button'
import { sair } from '../(auth)/actions'

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const profile = await requireProfile()
  const demo = isDemoMode()
  const usuario = `${profile.nome || profile.email} · ${ROTULO_PERFIL[profile.role]}`
  const links: LinkNav[] = [
    { href: '/agenda', label: 'Agenda', icone: 'agenda' },
    { href: '/cancelamentos', label: 'Cancelamentos', icone: 'cancelamentos' },
    ...(profile.role === 'admin'
      ? ([
          { href: '/dashboard', label: 'Dashboard', icone: 'dashboard' },
          { href: '/admin/salas', label: 'Administração', icone: 'admin' },
        ] as LinkNav[])
      : []),
  ]

  // Rodapé dos menus (computador e celular): trocar perfil na demonstração ou sair.
  const rodape = (
    <>
      {demo &&
        outrosPerfis(profile.role).map((p) => (
          <Link
            key={p}
            href={`/demo/perfil?como=${p}`}
            prefetch={false}
            className="rounded-full px-3 py-2 text-sm text-amber-900 hover:bg-amber-50"
          >
            Ver como {ROTULO_PERFIL[p].toLowerCase()}
          </Link>
        ))}
      {!demo && (
        <form action={sair}>
          <Button type="submit" variant="outline" className="w-full">
            Sair
          </Button>
        </form>
      )}
    </>
  )

  return (
    <div className="flex min-h-screen">
      <MenuLateral links={links} usuario={usuario}>
        {rodape}
      </MenuLateral>

      <div className="flex min-w-0 flex-1 flex-col">
        {demo && (
          <div className="bg-amber-100 px-4 py-1.5 text-xs text-amber-950 sm:text-sm">
            <strong>Modo demonstração</strong>
            <span className="hidden sm:inline"> — dados fictícios</span>. Você está como <strong>{ROTULO_PERFIL[profile.role]}</strong>.
            <span className="hidden md:inline"> Troque de perfil no rodapé do menu.</span>
          </div>
        )}
        {/* Topo: no celular, botão do menu lateral e marca; em todas as telas, o sino no canto direito. */}
        <header className="sticky top-0 z-30 border-b bg-sidebar/95 backdrop-blur">
          <div className="flex h-14 items-center gap-2 px-2 md:h-12 md:px-4 lg:px-6">
            <MenuMobile links={links} usuario={usuario}>
              {rodape}
            </MenuMobile>
            <Marca className="md:hidden" />
            <div className="ml-auto">
              <SinoAprovacoes role={profile.role} />
            </div>
          </div>
        </header>
        <main className="mx-auto w-full min-w-0 max-w-[1600px] flex-1 p-3 sm:p-4 lg:p-6">{children}</main>
      </div>
    </div>
  )
}
