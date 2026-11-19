import { z } from 'zod';
import { NAME_SUFFIXES } from '../../../shared/player-name.mjs';
import { text } from './common.js';

export const nameSuffix = z.enum(['', ...NAME_SUFFIXES]).optional();

const dateOnly = z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a date picker (YYYY-MM-DD)').transform((value, context) => {
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    context.addIssue({ code: 'custom', message: 'Select a valid birthdate' });
    return z.NEVER;
  }
  return date;
});

export const addressInput = z.object({
  regionCode: z.string().trim().min(1).max(20),
  provinceCode: z.string().trim().min(1).max(20),
  cityCode: z.string().trim().min(1).max(20),
  barangayCode: z.string().trim().min(1).max(20),
  regionName: z.string().trim().max(200).optional(),
  provinceName: z.string().trim().max(200).optional(),
  cityName: z.string().trim().max(200).optional(),
  barangayName: z.string().trim().max(200).optional(),
}).strict();

export const profileUpdate = z.object({
  firstName: text.max(100).optional(),
  lastName: text.max(100).optional(),
  suffix: nameSuffix,
  middleInitial: z.string().trim().max(5).regex(/^[A-Za-z.]*$/, 'Use letters only').optional(),
  birthdate: dateOnly.optional(),
  sex: z.enum(['male', 'female']).optional(),
  address: addressInput.optional(),
  phone: z.string().trim().max(30).optional(),
  team: z.string().trim().max(120).optional(),
}).strict().refine(value => Object.keys(value).length > 0, 'Nothing to update');

export const documentKind = z.enum(['valid_id', 'guardian_id', 'birth_certificate', 'school_id']);

const relationship = z.enum(['parent', 'guardian', 'coach', 'relative', 'other']);

const managedFields = {
  firstName: text.max(100),
  lastName: text.max(100),
  suffix: nameSuffix,
  middleInitial: z.string().trim().max(5).regex(/^[A-Za-z.]*$/, 'Use letters only').optional(),
  birthdate: dateOnly,
  sex: z.enum(['male', 'female']),
  address: addressInput,
  team: z.string().trim().max(120).optional(),
  phone: z.string().trim().max(30).optional(),
  contactEmail: z.union([z.literal(''), z.string().trim().email().max(200)]).optional(),
  relationship,
};

export const managedPlayerInput = z.object({
  ...managedFields,
  consent: z.literal(true, { errorMap: () => ({ message: 'Confirm that you are authorized to register this person' }) }),
}).strict();

export const managedPlayerPatch = z.object({
  ...Object.fromEntries(Object.entries(managedFields).map(([key, schema]) => [key, schema.optional()])),
}).strict().refine(value => Object.keys(value).length > 0, 'Nothing to update');
