import { Router } from 'express';
import { z } from 'zod';
import { respectLock } from '../middleware/edit-lock.js';
import { roles } from '../middleware/require-role.js';
import { validate } from '../middleware/validate.js';
import { createProblemsController } from '../controllers/problems.js';

const decision = z.object({ status: z.string(), reason: z.string().trim().min(5).max(1000) }).strict();

/** Problems queue: staff handle facility issues and booking refunds, superadmins handle system issues. */
export function problemRouter(models, connection, auth) {
  const router = Router();
  const controller = createProblemsController(models, connection);
  router.get('/problems', auth, roles('staff'), controller.list);
  router.patch('/problems/:kind/:id', auth, roles('staff'), validate(decision),
    respectLock(models, req => ({ refund: 'refund', issue: 'issue' })[req.params.kind]), controller.decide);
  return router;
}
