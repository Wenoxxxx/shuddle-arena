import { Router } from 'express';
import { respectLock } from '../middleware/edit-lock.js';
import { z } from 'zod';
import { validate } from '../middleware/validate.js';

import { text } from '../validators/common.js';
import { roles } from '../middleware/require-role.js';
import { courtInput, courtHoursInput } from '../validators/facilities.js';
import { createCourtsController } from '../controllers/courts.js';

export function courtRouter(models, auth) {
  const router = Router();
  const controller = createCourtsController(models);
  const court = respectLock(models, 'court');
  router.get('/courts', controller.getCourts);
  router.get('/courts/all', auth, roles('court_owner', 'staff'), controller.getCourtsAll);
  router.get('/courts/:id', controller.getCourtsById);
  router.post('/courts/auto-number', auth, roles('court_owner', 'staff'), controller.postCourtsAutoNumber);
  router.post('/courts', auth, roles('court_owner', 'staff'), validate(courtInput), controller.postCourts);
  // Before /courts/:id so "rates" is not read as an id.
  router.patch('/courts/rates', auth, roles('court_owner', 'staff'), validate(z.object({ hourlyRate: z.number().min(0).max(1000000) }).strict()), controller.patchCourtsRates);
  router.patch('/courts/:id', auth, roles('court_owner', 'staff'), validate(courtInput.partial().extend({ status: z.enum(['available', 'maintenance', 'inactive']).optional(), statusNote: text.optional(), openTime: courtHoursInput.shape.openTime.optional(), closeTime: courtHoursInput.shape.closeTime.optional() })), court, controller.patchCourtsById);
  router.patch('/courts/:id/status', auth, roles('court_owner', 'staff'), validate(z.object({ status: z.enum(['available', 'maintenance', 'inactive']), statusNote: text.max(1000).optional() }).strict()), court, controller.patchCourtsByIdStatus);
  router.patch('/courts/:id/rate', auth, roles('court_owner', 'staff'), validate(z.object({ hourlyRate: z.number().min(0).max(1000000) }).strict()), court, controller.patchCourtsByIdRate);
  router.delete('/courts/:id', auth, roles('court_owner', 'staff'), court, controller.deleteCourtsById);
  router.patch('/courts/:id/hours', auth, roles('court_owner', 'staff'), validate(courtHoursInput), court, controller.patchCourtsByIdHours);
  return router;
}
