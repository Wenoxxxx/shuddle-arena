import { z } from 'zod';
import { id, text } from './common.js';

export const entryInput = z.object({
  categoryId: id,
  registrantId: id.optional(),
  teamName: z.string().trim().max(120).optional(),
  partnerId: id.optional(),
}).strict().superRefine((value, ctx) => {
  if (value.registrantId && value.partnerId) {
    ctx.addIssue({ code: 'custom', path: ['registrantId'], message: 'Registering another player is for singles only' });
  }
});

export const partnerResponse = z.object({
  action: z.enum(['accept', 'decline']),
  token: z.string().trim().max(500).optional(),
}).strict();

export const CANCEL_REASONS = {
  schedule_conflict: 'Schedule conflict',
  injury_illness: 'Injury or illness',
  partner_withdrew: 'Partner withdrew',
  cannot_attend: 'Cannot attend',
  other: 'Other',
};

export const cancelInput = z.object({
  reason: z.enum(Object.keys(CANCEL_REASONS)),
  note: text.max(500).optional(),
}).strict().superRefine((value, ctx) => {
  if (value.reason === 'other' && !value.note) {
    ctx.addIssue({ code: 'custom', path: ['note'], message: 'Explain the cancellation reason' });
  }
});
