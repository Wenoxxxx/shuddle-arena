import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../middleware/validate.js';
import { roles } from '../middleware/require-role.js';
import { createResultsController } from '../controllers/results.js';
import { createPickleballResultsController } from '../controllers/pickleball-results.js';
import { pickleballResultInput } from '../validators/pickleball-results.js';

export function resultsRouter(models, connection, auth) {
  const router = Router();
  const controller = createResultsController(models, connection);
  const pickleball = createPickleballResultsController(models, connection);
  const manager = [auth, roles('tournament_organizer')];

  // Pickleball final results, entered after the match; the service checks tournament scope and sport.
  router.post('/tournaments/:id/matches/:matchId/result', ...manager, validate(pickleballResultInput), pickleball.record);
  router.patch('/tournaments/:id/matches/:matchId/result', ...manager, validate(pickleballResultInput), pickleball.edit);

  // Signed-out, read-only tournament views for the landing page; the global read rate limit covers them.
  router.get('/public/tournaments', controller.guestTournaments);
  router.get('/public/tournaments/:id/results', controller.guestResults);
  router.get('/public/tournaments/:id/categories/:catId/results', controller.guestCategory);
  router.get('/tournaments/:id/categories/:catId/results', auth, controller.category);
  router.get('/tournaments/:id/results', auth, controller.results);
  router.get('/tournaments/:id/champions', ...manager, controller.champions);
  router.post('/tournaments/:id/complete', ...manager,
    validate(z.object({ confirm: z.boolean().default(false) }).strict()), controller.complete);
  router.post('/tournaments/:id/categories/:catId/entries/:entryId/disqualify', ...manager,
    validate(z.object({
      confirm: z.boolean().default(false),
      reason: z.string().trim().max(500).optional(),
    }).strict()), controller.disqualify);
  return router;
}
