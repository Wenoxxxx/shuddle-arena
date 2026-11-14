import { z } from 'zod';
import { date, text } from './common.js';

export const publicStatuses = ['open', 'closed', 'ongoing', 'completed'];

export const transitions = {
  draft:     ['open', 'cancelled'],
  open:      ['closed', 'postponed', 'cancelled'],
  closed:    ['ongoing', 'postponed', 'cancelled'],
  ongoing:   ['completed', 'postponed', 'cancelled'],
  completed: [],
  postponed: [],
  cancelled: [],
};

/** Fields that must be present before a draft may be published (draft -> open). */
export const publishRequiredFields = [
  'name', 'venue', 'startsAt', 'endsAt', 'registrationOpensAt', 'registrationClosesAt',
];

const timeHHmm = z.string().regex(/^\d{2}:\d{2}$/, 'Time must be HH:mm').optional();

const paymentInput = z.object({
  gcashQrUrl:       text.max(2048).optional(),
  bankDetails:      text.optional(),
  paymentDeadline:  date.optional(),
  refundPolicyText: text.optional(),
  withdrawalCutoff: date.optional(),
}).strict().optional();

const contactPersonInput = z.object({
  name:  text.max(255),
  phone: text.max(50).optional(),
  email: z.string().trim().email().optional(),
}).strict().optional();

export const tournamentInput = z.object({
  name:                   text.max(255),
  venue:                  text.max(500).optional(),
  description:            text.optional(),
  rules:                  text.optional(),
  posterUrl:              text.max(2048).optional(),
  startsAt:               date.optional(),
  endsAt:                 date.optional(),
  startTime:              timeHHmm,
  endTime:                timeHHmm,
  registrationOpensAt:    date.optional(),
  registrationClosesAt:   date.optional(),
  perPlayerCategoryLimit: z.number().int().min(1).max(100).optional(),
  jerseyOption:           z.boolean().optional(),
  payment:                paymentInput,
  contactPerson:          contactPersonInput,
}).strict();

export const tournamentPatch = z.object({
  name:                   text.max(255).optional(),
  venue:                  text.max(500).optional(),
  description:            text.optional(),
  rules:                  text.optional(),
  posterUrl:              text.max(2048).optional(),
  startsAt:               date.optional(),
  endsAt:                 date.optional(),
  startTime:              timeHHmm,
  endTime:                timeHHmm,
  registrationOpensAt:    date.optional(),
  registrationClosesAt:   date.optional(),
  perPlayerCategoryLimit: z.number().int().min(1).max(100).optional(),
  jerseyOption:           z.boolean().optional(),
  payment:                paymentInput,
  contactPerson:          contactPersonInput,
  status:                 z.enum(Object.keys(transitions)).optional(),
}).strict();

export const categoryInput = z.object({
  type:             z.enum(['singles', 'doubles']),
  gender:           z.enum(['mens', 'womens', 'mixed']),
  ageGroup:         text.max(50).optional(),
  levelLabel:       text.max(100).optional(),
  entryFee:         z.number().min(0).max(1000000),
  slotLimit:        z.number().int().min(2).max(10000),
  format:           z.enum(['group_then_knockout', 'round_robin', 'single_elimination']),
  numGroups:        z.number().int().min(2).max(64).optional(),
  groupSize:        z.number().int().min(2).max(64).optional(),
  qualifyPerGroup:  z.number().int().min(1).max(2).optional(),
  knockoutStartAt:  z.enum(['round_of_16', 'quarterfinals', 'semis', 'final']).optional(),
  requiresBirthCert: z.boolean().optional(),
}).strict();

export const categoryPatch = categoryInput.partial();
