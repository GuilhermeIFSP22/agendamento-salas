import { requireProfile } from '@/lib/auth/session'
import { NavLinks } from '@/components/layout/NavLinks'
import { Button } from '@/components/ui/button'
import { sair } from '../(auth)/actions'

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const profile = await requireProfile()
  const links = [
    { href: '/agenda', label: 'Agenda' },
    ...(profile.role === 'admin'
      ? [
          { href: '/dashboard', label: 'Dashboard' },
          { href: '/admin/salas', label: 'Administração' },
        ]
      : []),
  ]
  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-30 border-b bg-background/95 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-[1600px] items-center gap-4 px-4">
          <span className="font-semibold">Salas</span>
          <NavLinks links={links} />
          <div className="ml-auto flex items-center gap-3 text-sm">
            <span className="hidden text-muted-foreground sm:inline">
              {profile.nome || profile.email}
              {profile.role === 'admin' && ' · admin'}
            </span>
            <form action={sair}>
              <Button type="submit" variant="outline" size="sm">
                Sair
              </Button>
            </form>
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-[1600px] flex-1 p-4">{children}</main>
    </div>
  )
}
