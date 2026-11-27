import { Router } from 'express';
import { respectLock } from '../middleware/edit-lock.js';
import { z } from 'zod';
import { validate } from '../middleware/validate.js';
import { id, text } from '../validators/common.js';
import { roles } from '../middleware/require-role.js';
import { paymentInput, paymentTransition, refundTransition } from '../validators/payments.js';
import { createResourcesController } from '../controllers/resources.js';

const reviewFields = { rating: z.number().int().min(1).max(5), comment: text.optional() };

export function resourceRouter(models, connection, auth) {
  const router = Router();
  const controller = createResourcesController(models, connection);
  router.get('/reviews', controller.getReviews);
  router.get('/reviews/mine', auth, roles('player', 'tournament_organizer'), controller.getMyReviews);
  router.get('/reviews/bookings', auth, roles('player', 'tournament_organizer'), controller.getReviewableBookings);
  router.post('/reviews', auth, roles('player', 'tournament_organizer'), validate(z.object({ bookingId: id, ...reviewFields }).strict()), controller.postReviews);
  router.patch('/reviews/:id', auth, roles('player', 'tournament_organizer'), validate(z.object(reviewFields).strict()), controller.updateReview);
  router.get('/notifications', auth, controller.getNotifications);
  router.get('/notifications/unread-count', auth, controller.getUnreadNotificationCount);
  router.patch('/notifications/:id', auth, validate(z.object({ read: z.literal(true) }).strict()), controller.patchNotificationsById);
  router.get('/payments', auth, controller.getPayments);
  router.post('/payments', auth, validate(paymentInput), controller.postPayments);
  router.patch('/payments/:id', auth, validate(paymentTransition), respectLock(models, 'payment'), controller.patchPaymentsById);
  router.post('/bookings/:id/payment/confirm', auth, roles('staff'), validate(z.object({}).strict()), respectLock(models, 'booking'), controller.postBookingPaymentConfirmation);
  router.get('/refunds', auth, controller.getRefunds);
  router.patch('/refunds/:id', auth, validate(refundTransition), respectLock(models, 'refund'), controller.patchRefundsById);
  router.get('/reports', auth, controller.listOwnedRecords('reports', 'reports', 'requestedBy'));
  router.get('/issues', auth, controller.getIssues);
  router.post('/issues', auth, validate(z.object({ title: text.max(255), description: text, priority: z.enum(['low', 'medium', 'high', 'critical']), category: z.enum(['system', 'facility']) }).strict()), controller.postIssues);
  router.patch('/facility-staff/:id', auth, roles('court_owner'), validate(z.object({
    status: z.enum(['active', 'inactive']),
  }).strict()), respectLock(models, 'staff'), controller.patchFacilityStaffById);
  router.get('/staff', auth, roles('court_owner'), controller.getStaff);
  router.post('/staff', auth, roles('court_owner'), validate(z.object({ userId: id }).strict()), controller.postStaff);
  return router;
}
