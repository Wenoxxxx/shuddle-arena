import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../middleware/validate.js';

import { id, text } from '../validators/common.js';
import { roles } from '../middleware/require-role.js';
import { createResourcesController } from '../controllers/resources.js';

export function resourceRouter(models, auth) {
  const router = Router();
  const controller = createResourcesController(models);
  router.get('/rankings', controller.getRankings);
  router.get('/reviews', controller.getReviews);
  router.post('/reviews', auth, roles('player', 'tournament_organizer'), validate(z.object({ bookingId: id, rating: z.number().int().min(1).max(5), comment: text.optional() }).strict()), controller.postReviews);
  router.get('/notifications', auth, controller.getNotifications);
  router.patch('/notifications/:id', auth, validate(z.object({ read: z.literal(true) }).strict()), controller.patchNotificationsById);
  for (const [path, collection, ownerField] of [
    ['payments', 'payments', 'userId'], ['refunds', 'refund_requests', 'requestedBy'], ['reports', 'reports', 'requestedBy'],
  ]) router.get(`/${path}`, auth, controller.listOwnedRecords(path, collection, ownerField));
  router.get('/issues', auth, controller.getIssues);
  router.post('/issues', auth, validate(z.object({ facilityId: id, title: text.max(255), description: text, priority: z.enum(['low', 'medium', 'high', 'critical']) }).strict()), controller.postIssues);
  router.get('/users', auth, roles('superadmin'), controller.getUsers);
  router.patch('/users/:id', auth, roles('superadmin'), validate(z.object({ status: z.enum(['active', 'suspended', 'deleted']).optional(), roles: z.array(z.enum(['player', 'staff', 'court_owner', 'tournament_organizer', 'superadmin'])).min(1).optional() }).strict()), controller.patchUsersById);
  router.get('/facilities/:id/staff', auth, roles('court_owner'), controller.getFacilitiesByIdStaff);
  router.post('/facilities/:id/staff', auth, roles('court_owner'), validate(z.object({ userId: id, permissions: z.array(z.enum(['bookings', 'check_ins', 'reports', 'issues', 'refunds'])).min(1) }).strict()), controller.postFacilitiesByIdStaff);
  return router;
}
