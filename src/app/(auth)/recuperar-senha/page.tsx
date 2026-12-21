import { AuthForm } from '@/components/layout/AuthForm'
import { recuperarSenha } from '../actions'

export default function RecuperarSenhaPage() {
  return (
    <AuthForm
      title="Recuperar senha"
      description="Enviaremos um link para você criar uma nova senha."
      submit="Enviar link"
      action={recuperarSenha}
      fields={[{ name: 'email', label: 'E-mail', type: 'email', autoComplete: 'email' }]}
      footer={[{ href: '/login', label: 'Voltar ao login' }]}
    />
  )
}
