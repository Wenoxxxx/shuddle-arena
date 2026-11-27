import { z } from 'zod';
import { date, id, text } from './common.js';
import { CANCEL_REASONS } from './entries.js';

const reasonFields = {
  reason: z.enum(Object.keys(CANCEL_REASONS)),
  note: text.max(500).optional(),
};
const requireOtherNote = (value, ctx) => {
  if (value.reason === 'other' && !value.note) ctx.addIssue({ code: 'custom', path: ['note'], message: 'Explain the reason' });
};
const pageQuery = {
  page: z.coerce.number().int().min(1).max(100000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
};

export const withdrawInput = z.object(reasonFields).strict().superRefine(requireOtherNote);
export const requestDecisionInput = z.object({
  action: z.enum(['approve', 'deny']),
  note: text.max(500).optional(),
}).strict();
export const confirmInput = z.object({ confirm: z.boolean().default(false) }).strict();
export const lateEntryInput = z.object({
  action: z.enum(['refund', 'reset_draw']),
  reason: z.enum(Object.keys(CANCEL_REASONS)).optional(),
  note: text.max(500).optional(),
  confirm: z.boolean().default(false),
}).strict();
export const postponeInput = z.object({
  startsAt: date,
  endsAt: date,
  reason: text.max(500).optional(),
}).strict();
export const reopenRegistrationInput = z.object({
  registrationClosesAt: date,
}).strict();
export const organizerCancelInput = z.object({
  reason: text.min(3).max(500),
  confirm: z.boolean().default(false),
}).strict();
export const cancelTournamentInput = z.object({
  reason: text.max(500),
  confirm: z.boolean().default(false),
}).strict();
export const withdrawalListQuery = z.object({
  ...pageQuery,
  tournamentId: id.optional(),
  view: z.enum(['requests', 'withdrawn']).default('withdrawn'),
}).strict();
export const refundListQuery = z.object({
  ...pageQuery,
  tournamentId: id.optional(),
  status: z.enum(['pending', 'refunded', 'denied']).optional(),
  q: z.string().trim().max(40).optional(),
}).strict();
export const refundDecisionInput = z.object({
  decision: z.enum(['refunded', 'denied']),
  amount: z.coerce.number().min(0).max(1000000).optional(),
  reference: z.string().trim().max(120).optional(),
  note: z.string().trim().max(1000).optional(),
}).strict().superRefine((value, ctx) => {
  if (value.decision === 'refunded') {
    if (!(value.amount > 0)) ctx.addIssue({ code: 'custom', path: ['amount'], message: 'Enter the refunded amount' });
    if (!value.reference) ctx.addIssue({ code: 'custom', path: ['reference'], message: 'Enter the transfer reference' });
  }
  if (value.decision === 'denied' && !value.note) ctx.addIssue({ code: 'custom', path: ['note'], message: 'Explain why the refund is denied' });
});
