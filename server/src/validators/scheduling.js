import { z } from 'zod';
import { id } from './common.js';

const revision = z.number().int().nonnegative();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const time = z.string().regex(/^\d{2}:\d{2}$/);
// Accept retired fields from older clients and save only the active settings.
const scoring = z.object({
  restRequired: z.boolean().default(true),
  youreNextMinutes: z.number().int().min(0).max(1440),
  umpireSettings: z.object({
    wrongAttemptLimit: z.number().int().min(1).max(20),
    cooldownMinutes: z.number().int().min(1).max(1440),
    startEarlyMinutes: z.number().int().min(0).max(60).optional(),
    defaultTimerMinutes: z.number().int().min(1).max(120).default(5),
  }).strict().transform(({ wrongAttemptLimit, cooldownMinutes, defaultTimerMinutes }) => ({
    wrongAttemptLimit, cooldownMinutes, defaultTimerMinutes,
  })),
  walkoverPointCredit: z.object({
    winnerPoints: z.number().int().min(0).max(200),
    loserPoints: z.number().int().min(0).max(200),
  }).strict().nullable().optional(),
}).strict().transform(({ restRequired, youreNextMinutes, umpireSettings }) => ({
  restRequired, youreNextMinutes, umpireSettings,
}));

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
const flag = z.enum(['true', 'false']).default(false).transform(value => value === 'true' || value === true);
export const playerScheduleQuery = scheduleQuery.extend({
  status: z.enum(['scheduled', 'live', 'completed', 'walkover']).optional(),
  mine: flag,
}).strict();

const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
export const dayPlan = z.object({
  date, count: z.number().int().min(0).max(100), startTime: clock, endTime: clock,
  lunchStart: z.union([clock, z.literal('')]).default(''),
  lunchEnd: z.union([clock, z.literal('')]).default(''),
  dinnerStart: z.union([clock, z.literal('')]).default(''),
  dinnerEnd: z.union([clock, z.literal('')]).default(''),
}).strict().superRefine((d, ctx) => {
  const issue = (path, message) => ctx.addIssue({ code: 'custom', path, message });
  if (!(d.startTime < d.endTime)) issue(['endTime'], 'Day end must follow day start');
  const pairs = [
    ['lunch', d.lunchStart, d.lunchEnd],
    ['dinner', d.dinnerStart, d.dinnerEnd],
  ];
  for (const [name, start, end] of pairs) {
    if ((!start && end) || (start && !end)) issue([`${name}Start`], `Set both ${name} start and end, or neither`);
    if (start && end && !(d.startTime < start && start < end && end < d.endTime)) {
      issue([`${name}Start`], `Keep the ${name} break inside the daily window`);
    }
  }
  const spans = pairs.filter(([, s, e]) => s && e).map(([, s, e]) => [s, e]);
  if (spans.length === 2 && !(spans[0][1] <= spans[1][0])) {
    issue(['dinnerStart'], 'Dinner break must follow the lunch break');
  }
});
export const plannerInput = z.union([
  z.object({scheduleRevision:revision,link:z.object({courtId:id,listingId:id.nullable()}).strict()}).strict(),
  z.object({ scheduleRevision:revision, day:dayPlan }).strict(),
  z.object({ scheduleRevision:revision, option:z.string().max(100) }).strict(),
]);
