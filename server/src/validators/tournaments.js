import { z } from 'zod';
import { date, id, text } from './common.js';
import { DOCUMENT_REJECTION_REASONS, GUEST_DOCUMENT_REJECTION_REASONS, REJECTION_REASONS } from '../services/entries.js';
import { SPORTS } from '../services/sports.js';

export const publicStatuses = ['open', 'closed', 'ongoing', 'completed'];
export const sports = SPORTS;

const pickleballRules = z.object({
  rallyScoring:    z.boolean().optional(),
  timeoutsPerGame: z.number().int().min(0).max(5).optional(),
}).strict().optional();

export const transitions = {
  draft:     ['open', 'cancelled'],
  open:      ['closed', 'postponed', 'cancelled'],
  closed:    ['ongoing', 'postponed', 'cancelled'],
  ongoing:   ['completed', 'postponed', 'cancelled'],
  completed: [],
  postponed: ['open', 'closed', 'cancelled'], // resume with the new dates, or cancel
  cancelled: [],
};

/** Fields that must be present before a draft may be published (draft -> open). */
export const publishRequiredFields = [
  'name', 'venue', 'description', 'rules', 'posterUrl',
  'startsAt', 'endsAt', 'registrationOpensAt', 'registrationClosesAt',
];

const timeHHmm = z.string().regex(/^\d{2}:\d{2}$/, 'Time must be HH:mm').optional();

const blankObjectToUndefined = schema => z.preprocess(
  value => value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length === 0
    ? undefined
    : value,
  schema,
);

const paymentInput = blankObjectToUndefined(z.object({
  gcashQrUrl:       text.max(2048).optional(),
  bankDetails:      text.optional(),
  paymentDeadline:  date.optional(),
  reminderLeadHours: z.number().int().min(1).max(168).optional(),
  refundPolicyText: text.optional(),
  withdrawalCutoff: date.optional(),
}).strict().optional());

const contactPersonInput = blankObjectToUndefined(z.object({
  name:  text.max(255).optional(),
  phone: text.max(50).optional(),
  email: z.string().trim().email().optional(),
}).strict().optional());

export const tournamentInput = z.object({
  name:                   text.max(255),
  // Optional echo only: the server takes the sport from the organizer account.
  sport:                  z.enum(sports).optional(),
  pickleballRules,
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
  officialPlayersFrom:    date.nullable().optional(),
  perPlayerCategoryLimit: z.number().int().min(1).max(100).optional(),
  jerseyOption:           z.boolean().optional(),
  payment:                paymentInput,
  contactPerson:          contactPersonInput,
}).strict();

export const tournamentPatch = z.object({
  name:                   text.max(255).optional(),
  pickleballRules,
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
  officialPlayersFrom:    date.nullable().optional(),
  perPlayerCategoryLimit: z.number().int().min(1).max(100).optional(),
  jerseyOption:           z.boolean().optional(),
  payment:                paymentInput,
  contactPerson:          contactPersonInput,
  status:                 z.enum(Object.keys(transitions)).optional(),
}).strict();

const stageFormat = z.object({
  pointsPerGame: z.number().int().min(1).max(100), winBy: z.number().int().min(1).max(20).default(2),
  cap: z.number().int().min(1).max(200), gamesPerMatch: z.union([z.literal(1), z.literal(3)]),
  slotMinutes: z.number().int().min(1).max(1440),
}).strict().refine(value => value.cap >= value.pointsPerGame, 'Cap must be at least the points per game');

export const stageFormats = z.object({ bracket: stageFormat, knockout: stageFormat }).strict();

const categoryFields = z.object({
  stageFormats: stageFormats.optional(),
  type:             z.enum(['singles', 'doubles']),
  gender:           z.enum(['mens', 'womens', 'mixed']),
  ageGroup:         text.max(50).optional(),
  levelLabel:       text.max(100).optional(),
  entryFee:         z.number().min(0).max(1000000),
  slotLimit:        z.number().int().min(2).max(10000),
  format:           z.enum(['group_then_knockout', 'round_robin', 'single_elimination', 'double_elimination']),
  // Older clients can still send these fields. The draw calculates them from active entries.
  numGroups:        z.number().int().min(2).max(64).optional(),
  groupSize:        z.number().int().min(2).max(64).optional(),
  qualifyPerGroup:  z.number().int().min(1).max(2).optional(),
  knockoutStartAt:  z.enum(['round_of_16', 'quarterfinals', 'semis', 'final']).optional(),
  citySeparation:   z.boolean().optional(),
  requiresBirthCert: z.boolean().optional(),
}).strict();

function omitRetiredDrawFields(input) {
  delete input.numGroups;
  delete input.groupSize;
  delete input.knockoutStartAt;
  return input;
}

export const categoryInput = categoryFields.transform(omitRetiredDrawFields);
export const categoryPatch = categoryFields.partial().transform(omitRetiredDrawFields);

/** Manager approval/rejection of an entry that is currently UNDER_REVIEW. */
export const registrationDecision = z.object({
  action: z.enum(['approve', 'reject']),
  rejectionReason: z.enum(Object.keys(REJECTION_REASONS)).optional(),
  note: text.max(1000).optional(),
  playerId: id.optional(),
  guestIndex: z.coerce.number().int().min(0).max(10).optional(),
}).strict().superRefine((value, ctx) => {
  if (value.action === 'approve') {
    if (value.rejectionReason) {
      ctx.addIssue({ code: 'custom', path: ['rejectionReason'], message: 'Approval does not take a rejection reason' });
    }
    if (value.playerId) {
      ctx.addIssue({ code: 'custom', path: ['playerId'], message: 'Approval applies to every player in the entry' });
    }
    return;
  }
  if (!value.rejectionReason) {
    ctx.addIssue({ code: 'custom', path: ['rejectionReason'], message: 'Choose a rejection reason' });
    return;
  }
  if (DOCUMENT_REJECTION_REASONS.includes(value.rejectionReason) && !value.playerId) {
    ctx.addIssue({ code: 'custom', path: ['playerId'], message: 'Choose which player needs to re-upload a document' });
  }
  if (GUEST_DOCUMENT_REJECTION_REASONS.includes(value.rejectionReason) && value.guestIndex === undefined) {
    ctx.addIssue({ code: 'custom', path: ['guestIndex'], message: 'Choose which guest needs to re-upload a document' });
  }
  if (value.rejectionReason === 'other' && !value.note) {
    ctx.addIssue({ code: 'custom', path: ['note'], message: 'Explain the rejection in a note' });
  }
});
