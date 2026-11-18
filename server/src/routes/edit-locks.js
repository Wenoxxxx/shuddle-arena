import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../middleware/validate.js';
import { createEditLocksController } from '../controllers/edit-locks.js';

export function editLockRouter(models, config, auth) {
  const router = Router();
  const controller = createEditLocksController(models, config);
  // Scope is checked per resource in the service with the same rules as its edit routes.
  router.post('/locks/:resource/:id', auth, validate(z.object({}).strict()), controller.acquire);
  router.delete('/locks/:resource/:id', auth, controller.release);
  return router;
}
