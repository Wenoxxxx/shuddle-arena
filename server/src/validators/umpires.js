import { z } from 'zod';
import { id } from './common.js';

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const pageQuery = z.object({
  page: z.coerce.number().int().min(1).max(100000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
}).strict();

export const umpirePlayerQuery = pageQuery.extend({ q: z.string().trim().min(2).max(100) }).strict();
export const umpireAssignmentQuery = pageQuery.extend({
  day: day.optional(),
  courtId: id.optional(),
  status: z.enum(['invited', 'active', 'declined', 'revoked', 'expired']).optional(),
}).strict();
export const umpireEligibilityQuery = z.object({ playerId: id, courtId: id, day }).strict();
export const umpireInviteInput = z.object({
  playerId: id,
  tournamentCourtId: id.optional(),
  day: day.optional(),
  confirmEliminated: z.boolean().default(false),
}).strict().superRefine((value, context) => {
  if ((!value.tournamentCourtId && value.day) || (value.tournamentCourtId && !value.day)) {
    context.addIssue({ code: 'custom', message: 'Choose both a court and a day, or neither for a pool invite' });
  }
});
export const umpireRegenerateInput = z.object({
  playerId: id.optional(),
  confirmEliminated: z.boolean().default(false),
}).strict();
export const umpireAssignInput = z.object({
  matchId: id,
  confirmEliminated: z.boolean().default(false),
}).strict();
export const assignmentActionInput = z.object({}).strict();
export const umpireUnlockInput = z.object({
  assignmentId: id,
  name: z.string().trim().min(1).max(120).optional(),
  code: z.string().regex(/^\d{6}$/),
}).strict();
export const assignmentIdQuery = z.object({ assignmentId: id }).strict();
export const matchStartInput = z.object({
  assignmentId: id,
  expectedSequence: z.number().int().nonnegative(),
}).strict();
export const coinTossInput = z.object({
  assignmentId: id,
  expectedSequence: z.number().int().nonnegative(),
  serverSide: z.enum(['A', 'B']),
  serverPlayerId: id,
  receiverPlayerId: id,
  endA: z.enum(['near', 'far']),
}).strict();
export const scoreInput = z.object({
  assignmentId: id,
  expectedSequence: z.number().int().nonnegative(),
  side: z.enum(['A', 'B']),
}).strict();
export const scoreActionInput = z.object({
  assignmentId: id,
  expectedSequence: z.number().int().nonnegative(),
}).strict();
export const defaultTimerInput = z.object({
  assignmentId: id,
  expectedSequence: z.number().int().nonnegative(),
  absentSide: z.enum(['A', 'B', 'both']),
  absentPlayerId: id.optional(),
  absentPlayerIds: z.array(id).min(1).max(4).optional(),
}).strict();
export const defaultArrivedInput = scoreActionInput.extend({ absentPlayerIds: z.array(id).max(4).optional() });
export const defaultOverrideInput = z.object({
  note: z.string().trim().max(500).optional(),
}).strict();
export const retirementInput = scoreActionInput.extend({
  losingSide: z.enum(['A', 'B']),
  reason: z.string().trim().min(1).max(500),
}).strict();
export const managerMatchesQuery = pageQuery.extend({
  q: z.string().trim().min(1).max(100).optional(),
  tournamentId: id,
  status: z.enum(['scheduled', 'live', 'completed']).optional(),
}).strict();
export const liveMatchesQuery = pageQuery.extend({
  status: z.enum(['scheduled', 'live', 'completed']).optional(),
}).strict();
export const liveStreamQuery = z.object({
  match: id.optional(),
  tournament: z.union([id, z.array(id)]).optional(),
}).strict().refine(value => value.match || value.tournament, 'Subscribe to a match or a tournament');
export const resultRefine = (value, context) => {
  if (value.outcomeType === 'NORMAL' && !value.games?.length) {
    context.addIssue({ code: 'custom', path: ['games'], message: 'Normal result needs per-game scores' });
  }
  if (value.outcomeType === 'DOUBLE_DEFAULT' && value.winnerSide) {
    context.addIssue({ code: 'custom', path: ['winnerSide'], message: 'Double default has no winner' });
  }
  if (['WALKOVER', 'RETIRED', 'DISQUALIFIED'].includes(value.outcomeType) && !value.winnerSide) {
    context.addIssue({ code: 'custom', path: ['winnerSide'], message: 'Choose the winning side' });
  }
  if (value.outcomeType === 'DISQUALIFIED' && !value.reason?.trim()) {
    context.addIssue({ code: 'custom', path: ['reason'], message: 'Disqualification needs a reason' });
  }
  if (value.outcomeType === 'RETIRED' && !value.reason?.trim()) {
    context.addIssue({ code: 'custom', path: ['reason'], message: 'Retirement needs a reason' });
  }
};

/** Organizer-only correction: no umpire assignment, but a logged reason is required. */
export const organizerCorrectionInput = z.object({
  expectedSequence: z.number().int().nonnegative(),
  outcomeType: z.enum(['NORMAL', 'WALKOVER', 'RETIRED', 'DISQUALIFIED', 'DOUBLE_DEFAULT']),
  winnerSide: z.enum(['A', 'B']).nullable().optional(),
  games: z.array(z.object({
    a: z.number().int().min(0).max(200),
    b: z.number().int().min(0).max(200),
  }).strict()).max(3).optional(),
  reason: z.string().trim().min(1).max(500),
  confirm: z.boolean().default(false),
  resetDownstream: z.boolean().default(false),
}).strict().superRefine(resultRefine);

/** Organizer picks (or clears) the one umpire for a match. */
export const matchUmpireInput = z.object({
  assignmentId: id.nullable(),
  confirmEliminated: z.boolean().default(false),
  resendCode: z.boolean().default(false),
}).strict();
