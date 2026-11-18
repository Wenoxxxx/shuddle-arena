import { z } from 'zod';
import { id } from './common.js';

const revision = z.number().int().nonnegative();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const time = z.string().regex(/^\d{2}:\d{2}$/);
const scoring = z.object({
  restRequired: z.boolean().default(true),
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
}).strict();

export const scoringSettingsInput = scoring;

export const tournamentCourtInput = z.object({
  name: z.string().trim().min(1).max(100),
  courtListingId: id.nullable().optional(),
  windows: z.array(z.object({ date, startTime: time, endTime: time }).strict()).min(1).max(100),
}).strict();

export const scheduleGenerateInput = z.object({ remaining: z.boolean().optional(),  scheduleRevision: revision }).strict();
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

const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
export const dayPlan = z.object({
  date, count: z.number().int().min(0).max(100), startTime: clock, endTime: clock,
  breakStart: z.union([clock,z.literal('')]).default(''), breakEnd: z.union([clock,z.literal('')]).default(''),
}).strict().refine(d => d.startTime < d.endTime && ((!d.breakStart && !d.breakEnd) ||
  (d.startTime < d.breakStart && d.breakStart < d.breakEnd && d.breakEnd < d.endTime)), 'Check the daily window and break times');
export const plannerInput = z.union([
  z.object({scheduleRevision:revision,link:z.object({courtId:id,listingId:id.nullable()}).strict()}).strict(),
  z.object({ scheduleRevision:revision, day:dayPlan }).strict(),
  z.object({ scheduleRevision:revision, option:z.string().max(100) }).strict(),
]);
