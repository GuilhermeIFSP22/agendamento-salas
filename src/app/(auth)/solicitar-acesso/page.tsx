import { AuthForm } from '@/components/layout/AuthForm'
import { solicitarAcesso } from '../actions'

export const metadata = { title: 'Solicitar acesso · Núcleo Pulsare' }

export default function SolicitarAcessoPage() {
  return (
    <AuthForm
      title="Solicitar acesso"
      description="Preencha seus dados. O administrador vai analisar o pedido."
      submit="Enviar pedido"
      action={solicitarAcesso}
      honeypot
      fields={[
        { name: 'nome', label: 'Nome', type: 'text', autoComplete: 'name' },
        { name: 'email', label: 'E-mail', type: 'email', autoComplete: 'email' },
        { name: 'telefone', label: 'Telefone', type: 'tel', autoComplete: 'tel' },
      ]}
      footer={[{ href: '/login', label: 'Já tenho acesso' }]}
    />
  )
}
