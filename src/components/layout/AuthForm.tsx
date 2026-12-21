'use client'

import { useActionState } from 'react'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import type { FormState } from '@/app/(auth)/actions'

type Field = { name: string; label: string; type: string; autoComplete?: string }

export function AuthForm(props: {
  title: string
  description: string
  submit: string
  fields: Field[]
  action: (s: FormState, f: FormData) => Promise<FormState>
  footer?: { href: string; label: string }[]
  /** Campo invisível contra robôs: se vier preenchido, a action descarta o envio. */
  honeypot?: boolean
}) {
  const [state, formAction, pending] = useActionState(props.action, {})
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-xl">{props.title}</CardTitle>
        <CardDescription>{props.description}</CardDescription>
      </CardHeader>
      <CardContent>
        <form action={formAction} className="grid gap-4">
          {props.fields.map((f) => (
            <div key={f.name} className="grid gap-2">
              <Label htmlFor={f.name}>{f.label}</Label>
              <Input id={f.name} name={f.name} type={f.type} autoComplete={f.autoComplete} required />
            </div>
          ))}
          {props.honeypot && (
            <input name="site" type="text" tabIndex={-1} autoComplete="off" aria-hidden className="hidden" defaultValue="" />
          )}
          {state.error && <p className="text-sm text-destructive">{state.error}</p>}
          {state.message && <p className="text-sm text-muted-foreground">{state.message}</p>}
          <Button type="submit" disabled={pending} className="w-full">
            {pending ? 'Aguarde…' : props.submit}
          </Button>
          {props.footer?.map((f) => (
            <Link key={f.href} href={f.href} className="text-center text-sm text-muted-foreground hover:underline">
              {f.label}
            </Link>
          ))}
        </form>
      </CardContent>
    </Card>
  )
}
