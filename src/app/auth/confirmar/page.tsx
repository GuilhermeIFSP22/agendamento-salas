'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { createBrowserClient } from '@/lib/supabase/client'
import { destinoSeguro, parseHashSession } from '@/lib/auth/hash'

/** Conclui convites/recuperações cujo link traz a sessão no fragmento (#access_token=...). */
export default function ConfirmarPage() {
  const router = useRouter()
  const [erro, setErro] = useState<string | null>(null)

  useEffect(() => {
    const sessao = parseHashSession(window.location.hash)
    const next = new URLSearchParams(window.location.search).get('next')
    if (!sessao.ok) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- o fragmento da URL só existe no navegador
      setErro(sessao.error)
      return
    }
    const destino =
      next && next !== '/agenda' ? destinoSeguro(next) : sessao.type === 'invite' || sessao.type === 'recovery' ? '/nova-senha' : '/agenda'
    createBrowserClient()
      .auth.setSession({ access_token: sessao.access_token, refresh_token: sessao.refresh_token })
      .then(({ error }) => {
        if (error) setErro('Este link é inválido ou expirou. Peça um novo convite ou redefina sua senha.')
        else {
          window.history.replaceState(null, '', window.location.pathname) // remove os tokens da URL
          router.replace(destino)
        }
      })
  }, [router])

  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle>{erro ? 'Não foi possível entrar' : 'Confirmando acesso…'}</CardTitle>
          <CardDescription>{erro ?? 'Aguarde um instante.'}</CardDescription>
        </CardHeader>
        {erro && (
          <CardContent className="flex gap-4 text-sm">
            <Link href="/login" className="text-primary hover:underline">Ir para o login</Link>
            <Link href="/recuperar-senha" className="text-primary hover:underline">Redefinir senha</Link>
          </CardContent>
        )}
      </Card>
    </main>
  )
}
