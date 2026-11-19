import { z } from 'zod';
import { nameSuffix, addressInput } from './profile.js';
import { text } from './common.js';

const dateOnly = z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a date picker (YYYY-MM-DD)').transform((value, ctx) => {
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    ctx.addIssue({ code: 'custom', message: 'Select a valid birthdate' });
    return z.NEVER;
  }
  return date;
});

export const verificationSubmit = z.object({
  firstName: text.max(100),
  lastName: text.max(100),
  middleName: z.string().trim().max(100).optional().default(''),
  suffix: nameSuffix,
  birthdate: dateOnly,
  sex: z.enum(['male', 'female']),
  address: addressInput,
  phone: z.string().trim().min(7).max(30),
  team: z.string().trim().max(120).optional().default(''),
  birthdateConfirmed: z.literal(true, { errorMap: () => ({ message: 'Confirm your birthdate is correct. It cannot be changed.' }) }),
}).strict();

export const verificationDecision = z.object({
  action: z.enum(['approve', 'reject']),
  reason: z.string().trim().min(1).max(50).optional(),
  note: z.string().trim().max(1000).optional().default(''),
}).strict().superRefine((value, ctx) => {
  if (value.action === 'reject' && !value.reason) {
    ctx.addIssue({ code: 'custom', path: ['reason'], message: 'Choose a rejection reason' });
  }
});

const changeName = text.max(100);

export const changeRequestSubmit = z.object({
  reason: z.enum(['marriage', 'legal_name_change', 'correction', 'other']),
  explanation: z.string().trim().max(1000).optional().default(''),
  requestedFirstName: changeName,
  requestedLastName: changeName,
  requestedMiddleName: z.string().trim().max(100).optional().default(''),
  requestedSuffix: nameSuffix,
  requestedSex: z.enum(['male', 'female']),
}).strict().superRefine((value, ctx) => {
  if ((value.reason === 'other' || value.reason === 'correction') && !value.explanation.trim()) {
    ctx.addIssue({ code: 'custom', path: ['explanation'], message: 'Explain the requested change' });
  }
});
