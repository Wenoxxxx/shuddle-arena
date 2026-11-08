import { z } from 'zod';
import { date, id, text } from './common.js';

const slotFields = { courtId: id, startAt: date, endAt: date };
const ordered = value => value.endAt > value.startAt;

export const slotInput = z.object(slotFields).strict().refine(ordered, 'endAt must be after startAt');
export const walkInInput = z.object({ ...slotFields, guestName: text.max(100), notes: text.max(500).optional() }).strict().refine(ordered, 'endAt must be after startAt');
