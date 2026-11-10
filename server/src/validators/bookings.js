import { z } from 'zod';
import { date, id, text } from './common.js';

const slotFields = { courtId: id, startAt: date, endAt: date };
const ordered = value => value.endAt > value.startAt;

export const bookingColor = z.enum(['yellow', 'green', 'blue', 'purple', 'pink', 'orange', 'teal']);

export const slotInput = z.object(slotFields).strict().refine(ordered, 'endAt must be after startAt');
const email = z.string().trim().max(320);
export const walkInInput = z.object({ ...slotFields, guestName: text.max(100).optional(), playerEmail: email.optional(), notes: text.max(500).optional() }).strict()
  .refine(ordered, 'endAt must be after startAt')
  .refine(value => Boolean(value.guestName?.trim() || value.playerEmail?.trim()), 'Enter a guest name or a member email');
