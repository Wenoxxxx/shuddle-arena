import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../middleware/validate.js';

import { id, text } from '../validators/common.js';
import { roles } from '../middleware/require-role.js';
import { facilityInput, courtInput, courtHoursInput } from '../validators/facilities.js';
import { createFacilitiesController } from '../controllers/facilities.js';

export function facilityRouter(models, auth) {
  const router = Router();
  const controller = createFacilitiesController(models);
  router.get('/facilities', controller.getFacilities);
  router.get('/facilities/mine', auth, roles('court_owner', 'staff'), controller.getFacilitiesMine);
  router.get('/facilities/:id', controller.getFacilitiesById);
  router.get('/facilities/:id/courts', auth, roles('court_owner', 'staff'), controller.getFacilitiesByIdCourts);
  router.post('/facilities/:id/courts', auth, roles('court_owner', 'staff'), controller.postFacilitiesByIdCourts);
  router.patch('/courts/:id/hours', auth, roles('court_owner', 'staff'), validate(courtHoursInput), controller.patchCourtsByIdHours);
  router.delete('/courts/:id', auth, roles('court_owner', 'staff'), controller.deleteCourtsById);
  router.post('/facilities', auth, roles('court_owner'), validate(facilityInput), controller.postFacilities);
  router.patch('/facilities/:id', auth, roles('court_owner'), validate(facilityInput.partial().extend({ status: z.enum(['active', 'suspended', 'archived']).optional() })), controller.patchFacilitiesById);
  router.get('/courts', controller.getCourts);
  router.get('/courts/:id', controller.getCourtsById);
  router.post('/courts', auth, roles('court_owner'), validate(courtInput.extend({ facilityId: id })), controller.postCourts);
  router.patch('/courts/:id', auth, roles('court_owner'), validate(courtInput.partial().extend({ status: z.enum(['available', 'maintenance', 'inactive']).optional(), statusNote: text.optional() })), controller.patchCourtsById);
  return router;
}
