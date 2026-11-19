import { z } from 'zod';
import { nameSuffix } from './profile.js';
import { text } from './common.js';
import { RECOVERY_DECISION_REASONS } from '../services/account-recovery.js';

const dateOnly = z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a date picker (YYYY-MM-DD)').transform((value, ctx) => {
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    ctx.addIssue({ code: 'custom', message: 'Select a valid birthdate' });
    return z.NEVER;
  }
  return date;
});

export const recoverySubmit = z.object({
  firstName: text.max(100),
  lastName: text.max(100),
  middleName: z.string().trim().max(100).optional().default(''),
  suffix: nameSuffix,
  birthdate: dateOnly,
  note: z.string().trim().min(3).max(1000),
}).strict();

export const recoveryDecision = z.object({
  action: z.enum(['approve', 'decline']),
  reason: z.string().trim().min(1).max(50).optional(),
  note: z.string().trim().max(1000).optional().default(''),
}).strict().superRefine((value, ctx) => {
  if (value.action === 'decline' && !value.reason) {
    ctx.addIssue({ code: 'custom', path: ['reason'], message: 'Choose a decline reason' });
  }
  if (value.reason && !RECOVERY_DECISION_REASONS[value.reason]) {
    ctx.addIssue({ code: 'custom', path: ['reason'], message: 'Choose a valid reason' });
  }
});
