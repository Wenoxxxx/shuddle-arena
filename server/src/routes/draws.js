import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../middleware/validate.js';
import { roles } from '../middleware/require-role.js';
import { createDrawsController } from '../controllers/draws.js';

const revision = z.number().int().nonnegative();
const confirm = z.boolean().default(false);

export function drawRouter(models, connection, auth) {
  const router = Router();
  const controller = createDrawsController(models, connection);
  const manager = [auth, roles('tournament_organizer')];
  const request = schema => [...manager, validate(schema)];
  const actionInput = z.object({ drawRevision: revision, confirm }).strict();

  router.get('/tournaments/:id/categories/:catId/draw', ...manager, controller.getManager);
  router.post('/tournaments/:id/categories/:catId/draw/generate',
    ...request(z.object({ drawRevision: revision }).strict()), controller.generate);
  router.post('/tournaments/:id/categories/:catId/draw/regenerate',
    ...request(actionInput), controller.regenerate);
  router.post('/tournaments/:id/categories/:catId/draw/lock',
    ...request(actionInput), controller.lock);
  router.post('/tournaments/:id/categories/:catId/draw/reset',
    ...request(actionInput), controller.reset);
  router.post('/tournaments/:id/categories/:catId/draw/move',
    ...request(z.object({ drawRevision: revision, entryA: z.string(), entryB: z.string() }).strict()), controller.move);
  router.post('/tournaments/:id/categories/:catId/draw/seed',
    ...request(z.object({ drawRevision: revision, entryId: z.string(), seed: z.number().int().positive().nullable() }).strict()), controller.seed);
  router.get('/tournaments/:id/draw', auth, roles('player'), controller.getPlayer);
  return router;
}
