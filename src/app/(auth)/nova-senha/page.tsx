import { AuthForm } from '@/components/layout/AuthForm'
import { definirNovaSenha } from '../actions'

export default function NovaSenhaPage() {
  return (
    <AuthForm
      title="Definir senha"
      description="Escolha uma senha com ao menos 8 caracteres."
      submit="Salvar senha"
      action={definirNovaSenha}
      fields={[
        { name: 'senha', label: 'Nova senha', type: 'password', autoComplete: 'new-password' },
        { name: 'confirmacao', label: 'Confirme a senha', type: 'password', autoComplete: 'new-password' },
      ]}
    />
  )
}
