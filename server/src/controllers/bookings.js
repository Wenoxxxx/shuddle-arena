import { z } from 'zod';
import { fail, get, isAdmin, list, sameId } from '../utils/http.js';
import { id } from '../validators/common.js';
import { facilityAccess, facilityOperationalAccess } from '../middleware/authorization.js';
import { slotInput } from '../validators/bookings.js';
import { activeStatuses, reserveCourt, cancelBooking, rescheduleBooking, withinCourtHours } from '../services/bookings.js';
import { integrationState } from '../services/integrations.js';
import { cancelCalendarBooking, createCalendarBooking, rescheduleCalendarBooking } from '../services/calendar.js';

/** Request handlers for bookings; dependencies are injected for testing. */
export function createBookingsController(models, connection, config) {

  return {
    getCourtsByIdAvailability: async (req, res) => {
      const { startAt, endAt } = slotInput.parse({ courtId: req.params.id, startAt: req.query.startAt, endAt: req.query.endAt });
      const court = await get(models.courts, req.params.id);
      if (!await models.facilities.exists({ _id: court.facilityId, status: 'active' })) fail(404, 'NOT_FOUND', 'Court not found');
      const occupied = await models.bookings.exists({ courtId: court._id, status: { $in: activeStatuses }, startAt: { $lt: endAt }, endAt: { $gt: startAt } });
      const durationMinutes = (endAt - startAt) / 60000;
      res.json({ data: { courtId: court._id, startAt, endAt, available: ['available', 'booked'].includes(court.status) && !occupied && withinCourtHours(court, startAt, durationMinutes) } });
    },
    getBookings: async (req, res) => {
      const filter = { playerId: req.user._id };
      let facilityId;
      if (req.query.facilityId) {
        facilityId = id.parse(req.query.facilityId);
        filter.facilityId = facilityId;
        await facilityAccess(models, req.user, facilityId, 'bookings');
        delete filter.playerId;
      }
      if (!facilityId) return list(models.bookings, filter, req, res);

      const query = z.object({
        page: z.coerce.number().int().min(1).max(100000).default(1),
        limit: z.coerce.number().int().min(1).max(100).default(20),
        facilityId: id,
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      }).parse(req.query);
      if (query.date) {
        const start = new Date(`${query.date}T00:00:00+08:00`);
        const end = new Date(start.getTime() + 86400000);
        filter.startAt = { $gte: start, $lt: end };
      }
      const [bookings, total] = await Promise.all([
        models.bookings.find(filter).sort({ startAt: 1, _id: 1 })
          .skip((query.page - 1) * query.limit).limit(query.limit).lean(),
        models.bookings.countDocuments(filter),
      ]);
      const [courts, players] = await Promise.all([
        models.courts.find({ _id: { $in: bookings.map(booking => booking.courtId) } }).select('name').lean(),
        models.users.find({ _id: { $in: bookings.map(booking => booking.playerId) } }).select('email profile.firstName profile.lastName').lean(),
      ]);
      const courtNames = new Map(courts.map(court => [String(court._id), court.name]));
      const playerNames = new Map(players.map(player => [
        String(player._id),
        [player.profile?.firstName, player.profile?.lastName].filter(Boolean).join(' ') || player.email,
      ]));
      res.json({
        data: bookings.map(booking => ({
          ...booking,
          courtName: courtNames.get(String(booking.courtId)) || 'Court',
          playerName: booking.guestName || playerNames.get(String(booking.playerId)) || 'Player',
        })),
        meta: { page: query.page, limit: query.limit, total },
      });
    },
    getBookingsSummary: async (req, res) => {
      const query = z.object({ facilityId: id, month: z.string().regex(/^\d{4}-\d{2}$/) }).parse(req.query);
      await facilityAccess(models, req.user, query.facilityId, 'bookings');
      const [year, monthNumber] = query.month.split('-').map(Number);
      const nextMonth = `${monthNumber === 12 ? year + 1 : year}-${String(monthNumber % 12 + 1).padStart(2, '0')}`;
      const bookings = await models.bookings.find({
        facilityId: query.facilityId, status: { $in: activeStatuses },
        startAt: { $gte: new Date(`${query.month}-01T00:00:00+08:00`), $lt: new Date(`${nextMonth}-01T00:00:00+08:00`) },
      }).select('startAt durationMinutes').lean();
      const days = {};
      for (const booking of bookings) {
        const day = new Date(booking.startAt.getTime() + 8 * 3600000).toISOString().slice(0, 10);
        days[day] ??= { date: day, bookings: 0, bookedMinutes: 0 };
        days[day].bookings += 1;
        days[day].bookedMinutes += booking.durationMinutes ?? 0;
      }
      res.json({ data: Object.values(days).sort((left, right) => left.date.localeCompare(right.date)) });
    },
    postWalkIns: async (req, res) => {
      const court = await get(models.courts, req.input.courtId);
      await facilityAccess(models, req.user, court.facilityId, 'bookings');
      res.status(201).json({ data: await reserveCourt(models, connection, req.user, req.input, true) });
    },
    postBookings: async (req, res) => {
      const calendar = await integrationState(models, config, 'calcom');
      let booking = await reserveCourt(models, connection, req.user, req.input);
      let calendarSyncError;
      if (req.user.roles.includes('player') && calendar.enabled) {
        try {
          const [court, facility] = await Promise.all([
            models.courts.findById(booking.courtId).lean(),
            models.facilities.findById(booking.facilityId).lean(),
          ]);
          const linked = await createCalendarBooking(models, config, req.user, {
            startAt: booking.startAt, durationMinutes: booking.durationMinutes,
            bookingId: booking._id, court, facility,
          });
          booking = await models.bookings.findByIdAndUpdate(booking._id, {
            $set: { calcomBookingUid: linked?.uid, calcomSyncStatus: linked?.uid ? 'synced' : 'failed' },
          }, { new: true });
          if (!linked?.uid) calendarSyncError = 'Cal.com did not return a booking ID.';
        } catch (failure) {
          await models.bookings.findByIdAndUpdate(booking._id, { $set: { calcomSyncStatus: 'failed' } });
          calendarSyncError = failure.message;
        }
      }
      res.status(201).json({ data: { ...booking.toObject(), ...(calendarSyncError ? { calendarSyncError } : {}) } });
    },
    patchBookingsById: async (req, res) => {
      const booking = await get(models.bookings, req.params.id);
      await facilityAccess(models, req.user, booking.facilityId, 'bookings');
      const updated = await rescheduleBooking(models, connection, booking, req.input);
      let calendarSyncError;
      if (booking.calcomBookingUid) {
        try {
          const synced = await rescheduleCalendarBooking(models, config, booking.calcomBookingUid, {
            startAt: updated.startAt, durationMinutes: updated.durationMinutes,
          });
          await models.bookings.findByIdAndUpdate(updated._id, {
            $set: { calcomBookingUid: synced?.uid || booking.calcomBookingUid, calcomSyncStatus: 'synced' },
          });
          updated.calcomBookingUid = synced?.uid || booking.calcomBookingUid;
          updated.calcomSyncStatus = 'synced';
        } catch (failure) {
          calendarSyncError = failure.message;
          updated.calcomSyncStatus = 'failed';
          await models.bookings.findByIdAndUpdate(updated._id, { $set: { calcomSyncStatus: 'failed' } });
        }
      }
      res.json({ data: { ...updated.toObject(), ...(calendarSyncError ? { calendarSyncError } : {}) } });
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
      let calendarSyncError;
      if (booking.calcomBookingUid) {
        try {
          await cancelCalendarBooking(models, config, booking.calcomBookingUid, req.input.reason);
          await models.bookings.findByIdAndUpdate(updated._id, { $set: { calcomSyncStatus: 'synced' } });
          updated.calcomSyncStatus = 'synced';
        } catch (failure) {
          calendarSyncError = failure.message;
          updated.calcomSyncStatus = 'failed';
          await models.bookings.findByIdAndUpdate(updated._id, { $set: { calcomSyncStatus: 'failed' } });
        }
      }
      res.json({ data: { ...updated.toObject(), ...(calendarSyncError ? { calendarSyncError } : {}) } });
    }
  };
}
