import { z } from 'zod';
import { text } from './common.js';

export const courtInput = z.object({ sport: z.enum(['badminton', 'pickleball']).optional(), name: text.max(255), courtNumber: text.max(50), type: z.enum(['standard', 'tournament', 'vip']), description: z.string().trim().max(2000).optional(), hourlyRate: z.number().min(0).max(1000000) }).strict();
const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:mm');
export const courtHoursInput = z.object({ openTime: clock, closeTime: clock }).strict().refine(value => value.closeTime > value.openTime, 'Closing time must be after opening time');