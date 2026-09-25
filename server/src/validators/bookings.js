import { z } from 'zod';
import { date, id } from './common.js';

export const slotInput = z.object({ courtId: id, startAt: date, endAt: date }).strict().refine(value => value.endAt > value.startAt, 'endAt must be after startAt');