import Link from 'next/link'
import { requireProfile } from '@/lib/auth/session'
import { ROTULO_PERFIL } from '@/lib/auth/access'
import { isDemoMode, outrosPerfis } from '@/lib/demo'
import { NavLinks } from '@/components/layout/NavLinks'
import { MenuMobile } from '@/components/layout/MenuMobile'
import { Marca } from '@/components/layout/Marca'
import { SinoAprovacoes } from '@/components/cancelamentos/Sino'
import { Button } from '@/components/ui/button'
import { sair } from '../(auth)/actions'

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const profile = await requireProfile()
  const demo = isDemoMode()
  const links = [
    { href: '/agenda', label: 'Agenda' },
    { href: '/cancelamentos', label: 'Cancelamentos' },
    ...(profile.role === 'admin'
      ? [
          { href: '/dashboard', label: 'Dashboard' },
          { href: '/admin/salas', label: 'Administração' },
        ]
      : []),
  ]
  return (
    <div className="flex min-h-screen flex-col">
      {demo && (
        <div className="bg-amber-100 text-amber-950">
          <div className="mx-auto flex max-w-[1600px] flex-wrap items-center gap-x-3 gap-y-1 px-4 py-1.5 text-xs sm:text-sm">
            <span>
              <strong>Modo demonstração</strong>
              <span className="hidden sm:inline"> — dados fictícios</span>. Você está como <strong>{ROTULO_PERFIL[profile.role]}</strong>.
            </span>
            {outrosPerfis(profile.role).map((p) => (
              <Link key={p} href={`/demo/perfil?como=${p}`} prefetch={false} className="hidden font-medium underline underline-offset-2 md:inline">
                Ver como {ROTULO_PERFIL[p].toLowerCase()}
              </Link>
            ))}
          </div>
        </div>
      )}
      <header className="sticky top-0 z-30 border-b bg-[#fffdf3]/95 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-[1600px] items-center gap-2 px-2 sm:gap-4 sm:px-4">
          <MenuMobile links={links} usuario={`${profile.nome || profile.email} · ${ROTULO_PERFIL[profile.role]}`}>
            {demo &&
              outrosPerfis(profile.role).map((p) => (
                <Link
                  key={p}
                  href={`/demo/perfil?como=${p}`}
                  prefetch={false}
                  className="rounded-md px-3 py-2 text-sm text-amber-900 hover:bg-amber-50"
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
          </MenuMobile>
          <Marca />
          <NavLinks links={links} className="hidden md:flex" />
          <div className="ml-auto flex items-center gap-3 text-sm">
            <SinoAprovacoes role={profile.role} />
            <span className="hidden text-muted-foreground sm:inline">
              {profile.nome || profile.email} · {ROTULO_PERFIL[profile.role]}
            </span>
            {!demo && (
              <form action={sair} className="hidden md:block">
                <Button type="submit" variant="outline" size="sm">
                  Sair
                </Button>
              </form>
            )}
          </div>
        </div>
      </header>
      <main className="mx-auto w-full min-w-0 max-w-[1600px] flex-1 p-3 sm:p-4">{children}</main>
    </div>
  )
}
