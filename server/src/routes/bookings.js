import { slotStart, validCalendarDate } from '../../../shared/booking-calendar.mjs';
import { readCalendar } from '../services/booking-calendar.js';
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
  router.get('/bookings/availability', auth, async (req, res) => {
    const { date, sport } = z.object({
      date: z.string().refine(value => validCalendarDate(value), 'Choose a date within the next 30 days'),
      sport: z.enum(['badminton', 'pickleball']).optional(),
    }).parse(req.query);
    const [data, ongoingTournaments, blockedIds] = await Promise.all([
      readCalendar(models, date, sport),
      models.tournaments.find({ status: 'ongoing' }).select('name').sort({ name: 1 }).lean(),
      // A listed tournament day-plans courts before it goes ongoing; its blocks still take the courts.
      models.court_blocks.distinct('tournamentId', {
        status: 'active', tournamentId: { $ne: null },
        startAt: { $lt: slotStart(date, 24) }, endAt: { $gt: slotStart(date, 0) },
      }),
    ]);
    const extraIds = blockedIds.filter(id => !ongoingTournaments.some(event => String(event._id) === String(id)));
    const extra = extraIds.length
      ? await models.tournaments.find({ _id: { $in: extraIds } }).select('name').sort({ name: 1 }).lean()
      : [];
    res.json({ data, ongoingTournaments: [...ongoingTournaments, ...extra] });
  });
  router.get('/bookings', auth, controller.getBookings);
  router.get('/bookings/summary', auth, roles('staff', 'court_owner'), controller.getBookingsSummary);
  router.get('/bookings/members', auth, roles('staff', 'court_owner'), controller.getBookingsMembers);
  router.get('/bookings/revenue', auth, roles('court_owner'), controller.getBookingsRevenue);
  router.post('/bookings/walk-in', auth, roles('staff'), validate(walkInInput), controller.postWalkIns);
  router.post('/bookings', auth, roles('player', 'tournament_organizer'), validate(z.union([slotInput, z.object({ slots: z.array(slotInput).min(1).max(10) }).strict()])), controller.postBookings);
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
