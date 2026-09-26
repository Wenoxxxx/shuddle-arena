import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../middleware/validate.js';
import { id, text } from '../validators/common.js';
import { roles } from '../middleware/require-role.js';
import { paymentInput, paymentTransition, refundTransition } from '../validators/payments.js';
import { createResourcesController } from '../controllers/resources.js';

export function resourceRouter(models, connection, auth) {
  const router = Router();
  const controller = createResourcesController(models, connection);
  router.get('/rankings', controller.getRankings);
  router.get('/reviews', controller.getReviews);
  router.post('/reviews', auth, roles('player', 'tournament_organizer'), validate(z.object({ bookingId: id, rating: z.number().int().min(1).max(5), comment: text.optional() }).strict()), controller.postReviews);
  router.get('/notifications', auth, controller.getNotifications);
  router.patch('/notifications/:id', auth, validate(z.object({ read: z.literal(true) }).strict()), controller.patchNotificationsById);
  router.get('/payments', auth, controller.getPayments);
  router.post('/payments', auth, validate(paymentInput), controller.postPayments);
  router.patch('/payments/:id', auth, validate(paymentTransition), controller.patchPaymentsById);
  router.get('/refunds', auth, controller.getRefunds);
  router.patch('/refunds/:id', auth, validate(refundTransition), controller.patchRefundsById);
  router.get('/reports', auth, controller.listOwnedRecords('reports', 'reports', 'requestedBy'));
  router.get('/issues', auth, controller.getIssues);
  router.post('/issues', auth, validate(z.object({ facilityId: id, title: text.max(255), description: text, priority: z.enum(['low', 'medium', 'high', 'critical']) }).strict()), controller.postIssues);
  router.get('/users', auth, roles('superadmin'), controller.getUsers);
  router.patch('/users/:id', auth, roles('superadmin'), validate(z.object({ status: z.enum(['active', 'suspended', 'deleted']).optional(), roles: z.array(z.enum(['player', 'staff', 'court_owner', 'tournament_organizer', 'superadmin'])).min(1).optional() }).strict()), controller.patchUsersById);
  router.patch('/facility-staff/:id', auth, validate(z.object({
    permissions: z.array(z.enum(['bookings', 'check_ins', 'reports', 'issues', 'refunds'])).min(1).optional(),
    status: z.enum(['invited', 'active', 'inactive']).optional(),
  }).strict()), controller.patchFacilityStaffById);
  router.get('/facilities/:id/staff', auth, roles('court_owner'), controller.getFacilitiesByIdStaff);
  router.post('/facilities/:id/staff', auth, roles('court_owner'), validate(z.object({ userId: id, permissions: z.array(z.enum(['bookings', 'check_ins', 'reports', 'issues', 'refunds'])).min(1) }).strict()), controller.postFacilitiesByIdStaff);
  return router;
}
