import { z } from 'zod';
import { id, text } from './common.js';

const paymentMethods = z.enum(['gcash', 'maya', 'card', 'cash', 'bank', 'other']);

export const paymentInput = z.object({
  type: z.enum(['booking', 'tournament']),
  bookingId: id.optional(),
  registrationId: id.optional(),
  method: paymentMethods,
  provider: text.max(100),
  providerReference: text.max(255).optional(),
}).strict().refine(value => Boolean(value.bookingId) !== Boolean(value.registrationId), 'Provide exactly one payment target')
  .refine(value => (value.type === 'booking') === Boolean(value.bookingId), 'Payment type must match its target');

export const paymentTransition = z.object({ status: z.enum(['paid', 'failed']) }).strict();

export const refundTransition = z.object({ status: z.enum(['approved', 'rejected', 'processed']) }).strict();
