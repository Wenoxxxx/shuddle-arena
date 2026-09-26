import { fail, get, isAdmin, list, sameId } from '../utils/http.js';
import { id } from '../validators/common.js';
import { facilityAccess, facilityOperationalAccess } from '../middleware/authorization.js';
import { slotInput } from '../validators/bookings.js';
import { activeStatuses, reserveCourt, cancelBooking } from '../services/bookings.js';

/** Request handlers for bookings; dependencies are injected for testing. */
export function createBookingsController(models, connection) {

  return {
    getCourtsByIdAvailability: async (req, res) => {
      const { startAt, endAt } = slotInput.parse({ courtId: req.params.id, startAt: req.query.startAt, endAt: req.query.endAt });
      const court = await get(models.courts, req.params.id);
      if (!await models.facilities.exists({ _id: court.facilityId, status: 'active' })) fail(404, 'NOT_FOUND', 'Court not found');
      const occupied = await models.bookings.exists({ courtId: court._id, status: { $in: activeStatuses }, startAt: { $lt: endAt }, endAt: { $gt: startAt } });
      res.json({ data: { courtId: court._id, startAt, endAt, available: ['available', 'booked'].includes(court.status) && !occupied } });
    },
    getBookings: async (req, res) => {
      const filter = { playerId: req.user._id };
      if (req.query.facilityId) {
        filter.facilityId = id.parse(req.query.facilityId);
        await facilityAccess(models, req.user, filter.facilityId, 'bookings');
        delete filter.playerId;
      }
      await list(models.bookings, filter, req, res);
    },
    postBookings: async (req, res) => {
      const booking = await reserveCourt(models, connection, req.user, req.input);
      res.status(201).json({ data: booking });
    },
    transitionBooking: (action, from, to, timeField) => async (req, res) => {
      const booking = await get(models.bookings, req.params.id);
      await facilityOperationalAccess(models, req.user, booking.facilityId, action === 'confirm' ? 'bookings' : 'check_ins');
      const updated = await models.bookings.findOneAndUpdate({ _id: booking._id, status: from }, { $set: { status: to, ...(timeField ? { [timeField]: new Date() } : {}) } }, { new: true, runValidators: true });
      if (!updated) fail(409, 'CONFLICT', `Booking must be ${from} before ${action}`);
      res.json({ data: updated });
    },
    patchBookingsByIdCancel: async (req, res) => {
      const booking = await get(models.bookings, req.params.id);
      if (!sameId(booking.playerId, req.user._id) && !isAdmin(req.user)) {
        if (!req.user.roles.includes('staff')) fail(403, 'FORBIDDEN', 'Only the booking player or facility staff may cancel');
        await facilityOperationalAccess(models, req.user, booking.facilityId, 'bookings');
      }
      const updated = await cancelBooking(models, connection, req.user, booking, req.input.reason);
      res.json({ data: updated });
    }
  };
}
