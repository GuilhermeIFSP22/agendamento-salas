'use client'

import { useState, useTransition } from 'react'
import { CheckIcon, ChevronsUpDownIcon, PlusIcon } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { criarClienteRapido } from '@/app/(app)/agenda/actions'
import type { Cliente } from '@/lib/types/domain'
import { cn } from '@/lib/utils'

export function ClienteCombobox(props: {
  clientes: Cliente[]
  value: string | null
  onChange: (id: string | null) => void
  onCreated: (c: Cliente) => void
}) {
  const [open, setOpen] = useState(false)
  const [busca, setBusca] = useState('')
  const [novo, setNovo] = useState<{ nome: string; telefone: string } | null>(null)
  const [pending, startTransition] = useTransition()
  const atual = props.clientes.find((c) => c.id === props.value)

  function salvarNovo() {
    if (!novo) return
    startTransition(async () => {
      const res = await criarClienteRapido({ nome: novo.nome, telefone: novo.telefone })
      if (!res.ok) {
        toast.error(res.error)
        return
      }
      props.onCreated(res.data)
      props.onChange(res.data.id)
      setNovo(null)
      setOpen(false)
      toast.success('Cliente cadastrado')
    })
  }

  return (
    <Popover open={open} onOpenChange={(o) => { setOpen(o); if (!o) setNovo(null) }}>
      <PopoverTrigger
        render={<Button type="button" variant="outline" className="w-full justify-between font-normal" />}
      >
        <span className={cn('truncate', !atual && 'text-muted-foreground')}>{atual?.nome ?? 'Sem cliente'}</span>
        <ChevronsUpDownIcon className="opacity-50" />
      </PopoverTrigger>
      <PopoverContent className="w-(--anchor-width) min-w-64 p-0" align="start">
        {novo ? (
          <div className="grid gap-2 p-3">
            <p className="text-sm font-medium">Novo cliente</p>
            <Input
              autoFocus
              placeholder="Nome"
              value={novo.nome}
              onChange={(e) => setNovo({ ...novo, nome: e.target.value })}
            />
            <Input
              placeholder="Telefone (opcional)"
              value={novo.telefone}
              onChange={(e) => setNovo({ ...novo, telefone: e.target.value })}
            />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" size="sm" onClick={() => setNovo(null)}>
                Voltar
              </Button>
              <Button type="button" size="sm" disabled={pending || !novo.nome.trim()} onClick={salvarNovo}>
                {pending ? 'Salvando…' : 'Cadastrar'}
              </Button>
            </div>
          </div>
        ) : (
          <Command>
            <CommandInput placeholder="Buscar cliente…" value={busca} onValueChange={setBusca} />
            <CommandList>
              <CommandEmpty>Nenhum cliente encontrado.</CommandEmpty>
              <CommandGroup>
                <CommandItem forceMount value="__sem_cliente__" onSelect={() => { props.onChange(null); setOpen(false) }}>
                  <CheckIcon className={cn(props.value ? 'opacity-0' : 'opacity-100')} />
                  Sem cliente
                </CommandItem>
                {props.clientes.map((c) => (
                  <CommandItem key={c.id} value={`${c.nome} ${c.id}`} onSelect={() => { props.onChange(c.id); setOpen(false) }}>
                    <CheckIcon className={cn(props.value === c.id ? 'opacity-100' : 'opacity-0')} />
                    {c.nome}
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
            <div className="border-t p-1">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="w-full justify-start"
                onClick={() => setNovo({ nome: busca, telefone: '' })}
              >
                <PlusIcon />
                <span className="truncate">Novo cliente{busca ? `: “${busca}”` : ''}</span>
              </Button>
            </div>
          </Command>
        )}
      </PopoverContent>
    </Popover>
  )
}
