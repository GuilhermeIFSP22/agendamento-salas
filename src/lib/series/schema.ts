import { z } from 'zod'
import { limiteFim } from './datas'

const DATA = /^\d{4}-\d{2}-\d{2}$/
const HORA = /^([01]\d|2[0-3]):[0-5]\d$/

/** Data da série que vai para outra sala e/ou outro horário (horário ocupado na sala escolhida). */
export const ajusteSerieSchema = z
  .object({
    data: z.string().regex(DATA, 'Data do ajuste inválida.'),
    sala_id: z.uuid({ message: 'Sala inválida.' }).optional(),
    hora_inicio: z.string().regex(HORA, 'Hora de início inválida.').optional(),
    hora_fim: z.string().regex(HORA, 'Hora de término inválida.').optional(),
  })
  .refine((a) => !a.hora_inicio === !a.hora_fim, { message: 'Informe início e fim do novo horário.', path: ['hora_fim'] })
  .refine((a) => !a.hora_inicio || !a.hora_fim || a.hora_fim > a.hora_inicio, {
    message: 'O fim deve ser depois do início.',
    path: ['hora_fim'],
  })

export type AjusteSerie = z.infer<typeof ajusteSerieSchema>

export const serieInputSchema = z
  .object({
    sala_id: z.uuid({ message: 'Sala inválida.' }),
    cliente_id: z.uuid().nullable(),
    titulo: z.string().trim().min(1, 'Informe um título.').max(120, 'Título muito longo (máx. 120).'),
    observacoes: z.string().max(1000, 'Observações muito longas (máx. 1000).').optional().nullable(),
    paciente: z.string().trim().max(120, 'Nome do paciente muito longo (máx. 120).').optional().nullable(),
    frequencia: z.enum(['diaria', 'semanal', 'quinzenal', 'mensal', 'anual', 'personalizada'], { message: 'Frequência inválida.' }),
    intervalo: z.number().int().min(1, 'Intervalo inválido.').max(52, 'Intervalo inválido.').optional(),
    unidade: z.enum(['dia', 'semana', 'mes']).nullable().optional(),
    dias_semana: z.array(z.number().int().min(0).max(6)).nullable().optional(),
    data_inicio: z.string().regex(DATA, 'Data de início inválida.'),
    data_fim: z.string().regex(DATA, 'Data de término inválida.'),
    hora_inicio: z.string().regex(HORA, 'Hora de início inválida.'),
    hora_fim: z.string().regex(HORA, 'Hora de término inválida.'),
    ajustes: z.array(ajusteSerieSchema).max(1000).optional(),
  })
  .refine((s) => s.hora_fim > s.hora_inicio, { message: 'O fim deve ser depois do início.', path: ['hora_fim'] })
  .refine((s) => s.data_fim >= s.data_inicio, {
    message: 'A data de término deve ser igual ou depois do início.',
    path: ['data_fim'],
  })
  .refine((s) => s.frequencia !== 'personalizada' || !!s.unidade, { message: 'Regra de repetição inválida.', path: ['unidade'] })
  .refine((s) => !(s.frequencia === 'personalizada' && s.unidade === 'semana' && !s.dias_semana?.length), {
    message: 'Escolha ao menos um dia da semana.',
    path: ['dias_semana'],
  })
  .refine((s) => s.data_fim <= limiteFim(s.data_inicio), {
    message: 'A série pode durar no máximo 12 meses.',
    path: ['data_fim'],
  })

export type SerieInput = z.infer<typeof serieInputSchema>
