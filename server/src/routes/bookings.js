import { Router } from 'express';
import { respectLock } from '../middleware/edit-lock.js';
import { z } from 'zod';
import { validate } from '../middleware/validate.js';

import { text } from '../validators/common.js';
import { roles } from '../middleware/require-role.js';
import { slotInput, walkInInput, bookingColor } from '../validators/bookings.js';
import { createBookingsController } from '../controllers/bookings.js';

export function bookingRouter(models, connection, config, auth) {
  const router = Router();
  const controller = createBookingsController(models, connection, config);
  const booking = respectLock(models, 'booking');
  router.get('/courts/:id/availability', controller.getCourtsByIdAvailability);
  router.get('/bookings', auth, controller.getBookings);
  router.get('/bookings/summary', auth, roles('staff', 'court_owner'), controller.getBookingsSummary);
  router.get('/bookings/members', auth, roles('staff', 'court_owner'), controller.getBookingsMembers);
  router.get('/bookings/revenue', auth, roles('court_owner'), controller.getBookingsRevenue);
  router.post('/bookings/walk-in', auth, roles('staff'), validate(walkInInput), controller.postWalkIns);
  router.post('/bookings', auth, roles('player', 'tournament_organizer'), validate(slotInput), controller.postBookings);
  router.patch('/bookings/:id', auth, roles('staff'), validate(slotInput), booking, controller.patchBookingsById);
  router.patch('/bookings/:id/color', auth, roles('staff'), validate(z.object({ color: bookingColor }).strict()), booking, controller.patchBookingsByIdColor);
  for (const [action, from, to, timeField] of [
    ['confirm', 'pending', 'confirmed', null],
    ['check-in', 'confirmed', 'checked_in', 'checkedInAt'],
    ['check-out', 'checked_in', 'completed', 'checkedOutAt'],
    ['reopen', 'completed', 'checked_in', null],
  ]) {
    router.patch(`/bookings/:id/${action}`, auth, roles('staff'), validate(z.object({}).strict()), booking, controller.transitionBooking(action, from, to, timeField));
  }
  router.patch('/bookings/:id/cancel', auth, validate(z.object({ reason: text }).strict()), controller.patchBookingsByIdCancel);
  return router;
}
