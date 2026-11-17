import { z } from 'zod';
import { id, text } from './common.js';
import { JERSEY_SIZES, PAYMENT_METHODS, PAYMENT_REJECTION_REASONS } from '../services/tournament-payments.js';

/** Text fields of the payment form (the proof file arrives separately as multipart). */
export const paymentSubmitFields = z.object({
  reference: z.string().trim().min(3).max(50),
  method: z.enum(PAYMENT_METHODS),
  amountPaid: z.coerce.number().positive().max(10000000),
  confirmed: z.literal('true', { message: 'Confirm the payment details before submitting' }),
});

/** Jersey sizes arrive as a JSON string from the form; each entry names a player and a size. */
export const jerseySizeList = z.array(z.object({
  playerId: id,
  size: z.enum(JERSEY_SIZES),
}));

export const paymentDecision = z.object({
  action: z.enum(['confirm', 'reject']),
  rejectionReason: z.enum(Object.keys(PAYMENT_REJECTION_REASONS)).optional(),
  note: text.max(1000).optional(),
}).strict().superRefine((value, ctx) => {
  if (value.action === 'confirm') {
    if (value.rejectionReason || value.note) {
      ctx.addIssue({ code: 'custom', path: ['rejectionReason'], message: 'Confirming takes no reason' });
    }
    return;
  }
  if (!value.rejectionReason) {
    ctx.addIssue({ code: 'custom', path: ['rejectionReason'], message: 'Choose a rejection reason' });
  }
  if (value.rejectionReason === 'other' && !value.note) {
    ctx.addIssue({ code: 'custom', path: ['note'], message: 'Explain the rejection in a note' });
  }
});

export const manualPaymentInput = z.object({
  registrationId: id,
  reference: z.string().trim().max(120).optional(),
}).strict();
