import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../middleware/validate.js';

import { text } from '../validators/common.js';
import { roles } from '../middleware/require-role.js';
import { courtInput, courtHoursInput } from '../validators/facilities.js';
import { createCourtsController } from '../controllers/courts.js';

export function courtRouter(models, auth) {
  const router = Router();
  const controller = createCourtsController(models);
  router.get('/courts', controller.getCourts);
  router.get('/courts/all', auth, roles('court_owner', 'staff'), controller.getCourtsAll);
  router.get('/courts/:id', controller.getCourtsById);
  router.post('/courts/auto-number', auth, roles('court_owner', 'staff'), controller.postCourtsAutoNumber);
  router.post('/courts', auth, roles('court_owner'), validate(courtInput), controller.postCourts);
  router.patch('/courts/:id', auth, roles('court_owner', 'staff'), validate(courtInput.partial().extend({ status: z.enum(['available', 'maintenance', 'inactive']).optional(), statusNote: text.optional(), openTime: courtHoursInput.shape.openTime.optional(), closeTime: courtHoursInput.shape.closeTime.optional() })), controller.patchCourtsById);
  router.patch('/courts/:id/status', auth, roles('court_owner', 'staff'), validate(z.object({ status: z.enum(['available', 'maintenance', 'inactive']), statusNote: text.max(1000).optional() }).strict()), controller.patchCourtsByIdStatus);
  router.patch('/courts/:id/rate', auth, roles('court_owner', 'staff'), validate(z.object({ hourlyRate: z.number().min(0).max(1000000) }).strict()), controller.patchCourtsByIdRate);
  router.delete('/courts/:id', auth, roles('court_owner', 'staff'), controller.deleteCourtsById);
  router.patch('/courts/:id/hours', auth, roles('court_owner', 'staff'), validate(courtHoursInput), controller.patchCourtsByIdHours);
  return router;
}
