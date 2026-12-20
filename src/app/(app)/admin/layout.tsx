import { requireProfile } from '@/lib/auth/session'
import { NavLinks } from '@/components/layout/NavLinks'

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireProfile({ admin: true })
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">Administração</h1>
        <NavLinks
          links={[
            { href: '/admin/salas', label: 'Salas' },
            { href: '/admin/clientes', label: 'Clientes' },
            { href: '/admin/horarios', label: 'Horários e fechamentos' },
            { href: '/admin/usuarios', label: 'Usuários' },
          ]}
        />
      </div>
      {children}
    </div>
  )
}
