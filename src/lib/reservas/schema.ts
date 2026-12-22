import { z } from 'zod'

export const reservaInputSchema = z
  .object({
    sala_id: z.uuid({ message: 'Sala inválida.' }),
    cliente_id: z.uuid().nullable(),
    titulo: z.string().trim().min(1, 'Informe um título.').max(120, 'Título muito longo (máx. 120).'),
    observacoes: z.string().max(1000, 'Observações muito longas (máx. 1000).').optional().nullable(),
    paciente: z.string().trim().max(120, 'Nome do paciente muito longo (máx. 120).').optional().nullable(),
    inicio: z.iso.datetime({ offset: true }),
    fim: z.iso.datetime({ offset: true }),
  })
  .refine((r) => new Date(r.fim) > new Date(r.inicio), { message: 'O fim deve ser depois do início.', path: ['fim'] })

export type ReservaInput = z.infer<typeof reservaInputSchema>

export const clienteRapidoSchema = z.object({
  nome: z.string().trim().min(1, 'Informe o nome.').max(120),
  email: z.email('E-mail inválido.').optional().or(z.literal('')),
  telefone: z.string().trim().max(40).optional(),
})

export type ClienteRapidoInput = z.infer<typeof clienteRapidoSchema>
