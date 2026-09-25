import { z } from 'zod';
import { date, text } from './common.js';

export const publicStatuses = ['published', 'registration_open', 'in_progress', 'completed'];
export const tournamentInput = z.object({
  name: text.max(255), description: text.optional(), format: z.enum(['singles', 'doubles', 'team']),
  category: text.max(100).optional(), rules: text.optional(),
  registration: z.object({ opensAt: date, closesAt: date, fee: z.number().min(0).max(1000000), capacity: z.number().int().min(2).max(1024) }).strict().refine(value => value.closesAt > value.opensAt, 'Registration closing time must follow opening time'),
  startsAt: date, endsAt: date,
}).strict().refine(value => value.endsAt > value.startsAt && value.startsAt >= value.registration.closesAt, 'Tournament must follow registration and end after it starts');
export const transitions = { draft: ['published', 'cancelled'], published: ['registration_open', 'cancelled'], registration_open: ['in_progress', 'cancelled'], in_progress: ['completed', 'cancelled'], completed: [], cancelled: [] };