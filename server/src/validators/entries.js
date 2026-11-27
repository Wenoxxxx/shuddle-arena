import { z } from 'zod';
import { id, text } from './common.js';
import { nameSuffix } from './profile.js';

const dateOnly = z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a date picker (YYYY-MM-DD)').transform((value, context) => {
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    context.addIssue({ code: 'custom', message: 'Select a valid birthdate' });
    return z.NEVER;
  }
  return date;
});

export const entryInput = z.object({
  categoryId: id,
  registrantId: id.optional(),
  teamName: z.string().trim().max(120).optional(),
  partnerId: id.optional(),
  guests: z.array(z.lazy(() => guestInput)).max(1).optional(),
}).strict().superRefine((value, ctx) => {
  if (value.registrantId && value.partnerId) {
    ctx.addIssue({ code: 'custom', path: ['registrantId'], message: 'Registering another player is for singles only' });
  }
  if (value.guests?.length && (value.registrantId || value.partnerId)) {
    ctx.addIssue({ code: 'custom', path: ['guests'], message: 'Guest entries cannot include account players' });
  }
});

/** Partner search: categoryId (optional) scopes out players who cannot join that category. */
export const partnerSearchQuery = z.object({
  q: z.string().trim().min(1).max(100),
  categoryId: id.optional(),
}).strict();

export const partnerResponse = z.object({
  action: z.enum(['accept', 'decline']),
  token: z.string().trim().max(500).optional(),
}).strict();

const guestRelationship = z.enum(['parent', 'guardian', 'coach', 'relative', 'other']);

export const guestInput = z.object({
  firstName: text.max(100),
  lastName: text.max(100),
  middleName: z.string().trim().max(100).optional().default(''),
  suffix: nameSuffix,
  birthdate: dateOnly,
  sex: z.enum(['male', 'female']),
  cityCode: z.string().trim().min(1).max(20),
  cityName: z.string().trim().max(200).optional().default(''),
  team: z.string().trim().max(120).optional().default(''),
  relationship: guestRelationship.nullable().optional(),
  consent: z.literal(true, { errorMap: () => ({ message: 'Confirm you are authorized to register this person and share their data' }) }),
  warningAcknowledged: z.literal(true, { errorMap: () => ({ message: 'Acknowledge that tournament history will not be recorded for guests' }) }),
}).strict();

export const guestCheckInput = z.object({
  firstName: text.max(100),
  lastName: text.max(100),
  birthdate: dateOnly,
}).strict();

export const guestPatchInput = z.object({
  firstName: text.max(100).optional(),
  lastName: text.max(100).optional(),
  middleName: z.string().trim().max(100).optional(),
  suffix: nameSuffix,
  birthdate: dateOnly.optional(),
  sex: z.enum(['male', 'female']).optional(),
  cityCode: z.string().trim().min(1).max(20).optional(),
  cityName: z.string().trim().max(200).optional(),
  team: z.string().trim().max(120).optional(),
  relationship: guestRelationship.optional(),
}).strict().refine(value => Object.keys(value).length > 0, 'Nothing to update');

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
