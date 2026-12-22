import { z } from 'zod'
import { limiteFim } from './datas'

const DATA = /^\d{4}-\d{2}-\d{2}$/
const HORA = /^([01]\d|2[0-3]):[0-5]\d$/

export const serieInputSchema = z
  .object({
    sala_id: z.uuid({ message: 'Sala inválida.' }),
    cliente_id: z.uuid().nullable(),
    titulo: z.string().trim().min(1, 'Informe um título.').max(120, 'Título muito longo (máx. 120).'),
    observacoes: z.string().max(1000, 'Observações muito longas (máx. 1000).').optional().nullable(),
    frequencia: z.enum(['semanal', 'quinzenal', 'mensal'], { message: 'Frequência inválida.' }),
    data_inicio: z.string().regex(DATA, 'Data de início inválida.'),
    data_fim: z.string().regex(DATA, 'Data de término inválida.'),
    hora_inicio: z.string().regex(HORA, 'Hora de início inválida.'),
    hora_fim: z.string().regex(HORA, 'Hora de término inválida.'),
  })
  .refine((s) => s.hora_fim > s.hora_inicio, { message: 'O fim deve ser depois do início.', path: ['hora_fim'] })
  .refine((s) => s.data_fim >= s.data_inicio, {
    message: 'A data de término deve ser igual ou depois do início.',
    path: ['data_fim'],
  })
  .refine((s) => s.data_fim <= limiteFim(s.data_inicio), {
    message: 'A série pode durar no máximo 6 meses.',
    path: ['data_fim'],
  })

export type SerieInput = z.infer<typeof serieInputSchema>
