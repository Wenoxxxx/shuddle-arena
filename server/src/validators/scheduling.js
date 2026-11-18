import { z } from 'zod';
import { id } from './common.js';

const revision = z.number().int().nonnegative();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const time = z.string().regex(/^\d{2}:\d{2}$/);
const scoring = z.object({
  pointsPerGame: z.number().int().min(1).max(100),
  winBy: z.number().int().min(1).max(20),
  cap: z.number().int().min(2).max(200),
  gamesPerMatch: z.union([z.literal(1), z.literal(3)]),
  roundOverrides: z.array(z.object({
    round: z.string().trim().min(1).max(100),
    pointsPerGame: z.number().int().min(1).max(100),
    winBy: z.number().int().min(1).max(20),
    cap: z.number().int().min(2).max(200),
    gamesPerMatch: z.union([z.literal(1), z.literal(3)]),
  }).strict()).max(50),
  matchDurationMinutes: z.object({
    oneGame: z.number().int().min(1).max(300),
    bestOfThree: z.number().int().min(1).max(300),
  }).strict(),
  gaps: z.object({
    coinTossBriefing: z.number().int().min(0).max(60),
    warmUp: z.number().int().min(0).max(60),
    interval: z.number().int().min(0).max(60),
    changeOfEnds: z.number().int().min(0).max(60),
  }).strict(),
  minimumRestMinutes: z.number().int().min(0).max(1440),
  youreNextMinutes: z.number().int().min(0).max(1440),
  umpireSettings: z.object({
    wrongAttemptLimit: z.number().int().min(1).max(20),
    cooldownMinutes: z.number().int().min(1).max(1440),
    startEarlyMinutes: z.number().int().min(0).max(60),
  }).strict(),
  walkoverPointCredit: z.object({
    winnerPoints: z.number().int().min(0).max(200),
    loserPoints: z.number().int().min(0).max(200),
  }).strict().nullable(),
  courtsUsed: z.number().int().min(1).max(50).nullable().optional(),
}).strict();

export const scoringSettingsInput = scoring;

export const tournamentCourtInput = z.object({
  name: z.string().trim().min(1).max(100),
  courtListingId: id.nullable().optional(),
  windows: z.array(z.object({ date, startTime: time, endTime: time }).strict()).min(1).max(100),
}).strict();

export const scheduleGenerateInput = z.object({ scheduleRevision: revision }).strict();
export const schedulePublishInput = z.object({ scheduleRevision: revision }).strict();
export const scheduleEditInput = z.object({
  scheduleRevision: revision,
  courtId: id.nullable(),
  date,
  startTime: time,
  locked: z.boolean().default(false),
}).strict();
export const scheduleSwapInput = z.object({
  scheduleRevision: revision,
  firstMatchId: id,
  secondMatchId: id,
}).strict();
export const scheduleCourtCancelInput = z.object({ scheduleRevision: revision }).strict();
export const scheduleQuery = z.object({
  page: z.coerce.number().int().min(1).max(100000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  categoryId: id.optional(),
  courtId: id.optional(),
  date: date.optional(),
  q: z.string().trim().min(1).max(100).optional(),
}).strict();
export const myMatchesQuery = pageQuery => pageQuery.extend({
  section: z.enum(['upcoming', 'past']).default('upcoming'),
}).strict();
