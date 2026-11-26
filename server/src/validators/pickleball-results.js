import { z } from 'zod';

const optionalText = max => z.string().trim().max(max).optional();

/** Organizer entry or edit of a pickleball final result. Score rules are checked in the service. */
export const pickleballResultInput = z.object({
  expectedSequence: z.number().int().nonnegative(),
  outcomeType: z.enum(['NORMAL', 'RETIRED', 'WALKOVER']).default('NORMAL'),
  winnerSide: z.enum(['A', 'B']).optional(),
  games: z.array(z.object({
    a: z.number().int().min(0).max(99),
    b: z.number().int().min(0).max(99),
  }).strict()).max(5).default([]),
  format: z.object({
    pointsPerGame: z.union([z.literal(11), z.literal(15), z.literal(21)]),
    gamesPerMatch: z.union([z.literal(1), z.literal(3), z.literal(5)]),
  }).strict().optional(),
  courtLabel: optionalText(60),
  refereeName: optionalText(120),
  notes: optionalText(500),
  resetDownstream: z.boolean().default(false),
}).strict().superRefine((value, context) => {
  if (value.outcomeType === 'NORMAL' && !value.games.length) {
    context.addIssue({ code: 'custom', path: ['games'], message: 'Enter the score of every game played' });
  }
  if (value.outcomeType !== 'NORMAL' && !value.winnerSide) {
    context.addIssue({ code: 'custom', path: ['winnerSide'], message: 'Choose the winning side' });
  }
  if (value.outcomeType === 'RETIRED' && !value.notes) {
    context.addIssue({ code: 'custom', path: ['notes'], message: 'A retirement needs a reason in the notes' });
  }
});
