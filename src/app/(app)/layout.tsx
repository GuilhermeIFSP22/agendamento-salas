import Link from 'next/link'
import { requireProfile } from '@/lib/auth/session'
import { ROTULO_PERFIL } from '@/lib/auth/access'
import { isDemoMode, outrosPerfis } from '@/lib/demo'
import { NavLinks } from '@/components/layout/NavLinks'
import { SinoCancelamentos } from '@/components/cancelamentos/Sino'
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
          <div className="mx-auto flex max-w-[1600px] flex-wrap items-center gap-x-3 gap-y-1 px-4 py-1.5 text-sm">
            <span>
              <strong>Modo demonstração</strong> — dados fictícios. Você está como <strong>{ROTULO_PERFIL[profile.role]}</strong>.
            </span>
            {outrosPerfis(profile.role).map((p) => (
              <Link key={p} href={`/demo/perfil?como=${p}`} prefetch={false} className="font-medium underline underline-offset-2">
                Ver como {ROTULO_PERFIL[p].toLowerCase()}
              </Link>
            ))}
          </div>
        </div>
      )}
      <header className="sticky top-0 z-30 border-b bg-background/95 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-[1600px] items-center gap-4 px-4">
          <span className="font-semibold">Salas</span>
          <NavLinks links={links} />
          <div className="ml-auto flex items-center gap-3 text-sm">
            <SinoCancelamentos role={profile.role} />
            <span className="hidden text-muted-foreground sm:inline">
              {profile.nome || profile.email} · {ROTULO_PERFIL[profile.role]}
            </span>
            {!demo && (
              <form action={sair}>
                <Button type="submit" variant="outline" size="sm">
                  Sair
                </Button>
              </form>
            )}
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-[1600px] flex-1 p-4">{children}</main>
    </div>
  )
}
