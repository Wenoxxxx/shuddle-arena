import { stageFormats } from '../validators/tournaments.js';
import { id } from '../validators/common.js';
import { Router } from 'express';
import { respectLock } from '../middleware/edit-lock.js';
import { z } from 'zod';
import { roles } from '../middleware/require-role.js';
import { validate } from '../middleware/validate.js';
import {
  dayPlan, plannerInput, playerScheduleQuery, scoringSettingsInput, scheduleCourtCancelInput, scheduleEditInput, scheduleGenerateInput,
  schedulePublishInput, scheduleQuery, scheduleSwapInput, tournamentCourtInput, myMatchesQuery,
} from '../validators/scheduling.js';
import { createSchedulingController } from '../controllers/scheduling.js';

const query = schema => (req, _res, next) => { req.queryInput = schema.parse(req.query); next(); };
const pageQuery = z.object({
  page: z.coerce.number().int().min(1).max(100000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
}).strict();

export function schedulingRouter(models, connection, auth) {
  const router = Router();
  const controller = createSchedulingController(models, connection);
  const manager = [auth, roles('tournament_organizer')];
  const player = [auth, roles('player')];
  router.get('/tournaments/:id/schedule', ...manager, query(scheduleQuery), controller.getManager);
  router.post('/tournaments/:id/schedule/fit', ...manager, validate(z.union([dayPlan,z.object({categoryId:id,stageFormats}).strict()])), controller.fit);
  router.get('/tournaments/:id/schedule/fit', ...manager, controller.fit);
  router.post('/tournaments/:id/schedule/configuration', ...manager, validate(plannerInput), controller.configure);
  router.patch('/tournaments/:id/scoring-settings', ...manager, validate(scoringSettingsInput), controller.saveSettings);
  router.post('/tournaments/:id/schedule/courts', ...manager, validate(tournamentCourtInput.extend({
    scheduleRevision: z.number().int().nonnegative(),
  }).strict()), controller.createCourt);
  router.post('/tournaments/:id/schedule/generate', ...manager, validate(scheduleGenerateInput), controller.generate);
  router.patch('/tournaments/:id/schedule/:matchId', ...manager, validate(scheduleEditInput), respectLock(models, 'match', 'matchId'), controller.edit);
  router.post('/tournaments/:id/schedule/swap', ...manager, validate(scheduleSwapInput), controller.swap);
  router.get('/tournaments/:id/schedule/:matchId/earliest', ...manager, controller.earliestPreview);
  router.post('/tournaments/:id/schedule/:matchId/earliest', ...manager, validate(scheduleCourtCancelInput), controller.moveEarliest);
  router.get('/tournaments/:id/schedule/conflicts', ...manager, query(pageQuery), controller.conflicts);
  router.post('/tournaments/:id/schedule/publish', ...manager, validate(schedulePublishInput), controller.publish);
  router.post('/tournaments/:id/schedule/courts/:courtId/cancel', ...manager, validate(scheduleCourtCancelInput), controller.cancelCourt);
  router.get('/tournaments/:id/schedule/player', ...player, query(playerScheduleQuery), controller.playerSchedule);
  router.get('/my/matches', ...player, query(myMatchesQuery(pageQuery)), controller.myMatches);
  router.get('/organizer/players', ...manager, query(z.object({
    tournamentId: z.string().regex(/^[a-f\d]{24}$/i),
    categoryId: z.string().regex(/^[a-f\d]{24}$/i).optional(),
    q: z.string().trim().min(1).max(100).optional(),
    page: z.coerce.number().int().min(1).max(100000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  }).strict()), controller.organizerPlayers);
  return router;
}
