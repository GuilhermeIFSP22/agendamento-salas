import { AuthForm } from '@/components/layout/AuthForm'
import { entrar } from '../actions'

export default function LoginPage() {
  return (
    <AuthForm
      title="Núcleo Pulsare · Salas"
      description="Entre com seu e-mail e senha."
      submit="Entrar"
      action={entrar}
      fields={[
        { name: 'email', label: 'E-mail', type: 'email', autoComplete: 'email' },
        { name: 'senha', label: 'Senha', type: 'password', autoComplete: 'current-password' },
      ]}
      footer={[
        { href: '/recuperar-senha', label: 'Esqueci minha senha' },
        { href: '/solicitar-acesso', label: 'Não tem acesso? Solicite aqui' },
      ]}
    />
  )
}
