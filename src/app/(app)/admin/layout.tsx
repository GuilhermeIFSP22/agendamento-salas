import { requireProfile } from '@/lib/auth/session'
import { NavLinks } from '@/components/layout/NavLinks'

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireProfile({ admin: true })
  return (
    <div className="grid gap-4">
      <div className="flex flex-col gap-2 md:flex-row md:flex-wrap md:items-center md:justify-between">
        <h1 className="text-lg font-semibold md:text-xl">Administração</h1>
        {/* No celular as abas viram uma linha única de pílulas, com rolagem horizontal e sem quebra. */}
        <div className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] md:mx-0 md:overflow-visible md:px-0 [&::-webkit-scrollbar]:hidden [&_a]:shrink-0 [&_a]:whitespace-nowrap max-md:[&_a]:rounded-full max-md:[&_a]:py-2 max-md:[&_nav]:w-max">
          <NavLinks
            links={[
              { href: '/admin/salas', label: 'Salas' },
              { href: '/admin/clientes', label: 'Clientes' },
              { href: '/admin/horarios', label: 'Horários e fechamentos' },
              { href: '/admin/usuarios', label: 'Usuários' },
            ]}
          />
        </div>
      </div>
      {children}
    </div>
  )
}
