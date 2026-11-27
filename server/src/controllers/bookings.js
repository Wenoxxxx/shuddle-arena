import { playerName } from '../../../shared/player-name.mjs';
import { z } from 'zod';
import { fail, get, isAdmin, list, sameId } from '../utils/http.js';
import { facilityAccess, facilityOperationalAccess } from '../middleware/authorization.js';
import { slotInput } from '../validators/bookings.js';
import { activeStatuses, memberDirectory, monthRange, revenueSummary, reserveCourt, reserveCourts, cancelBooking, rescheduleBooking, withinCourtHours } from '../services/bookings.js';
import { recordActivity } from '../services/activity.js';

const bookingStatuses = ['pending', 'confirmed', 'checked_in', 'completed', 'cancelled', 'no_show'];
const monthQuery = z.object({ month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/) });

/** Request handlers for bookings; dependencies are injected for testing. */
export function createBookingsController(models, connection, _config) {
  const withCourtNames = async bookings => {
    const courts = await models.courts.find({ _id: { $in: bookings.map(booking => booking.courtId) } }).select('name').lean();
    const names = new Map(courts.map(court => [String(court._id), court.name]));
    return bookings.map(booking => ({ ...booking, courtName: names.get(String(booking.courtId)) || 'Court' }));
  };

  return {
    getCourtsByIdAvailability: async (req, res) => {
      const { startAt, endAt } = slotInput.parse({ courtId: req.params.id, startAt: req.query.startAt, endAt: req.query.endAt });
      const court = await get(models.courts, req.params.id);
      if (!['available', 'booked'].includes(court.status)) fail(404, 'NOT_FOUND', 'Court not found');
      const [occupied, tournamentBlock] = await Promise.all([
        models.bookings.exists({ courtId: court._id, status: { $in: activeStatuses }, startAt: { $lt: endAt }, endAt: { $gt: startAt } }),
        models.court_blocks.findOne({ courtId: court._id, status: 'active', startAt: { $lt: endAt }, endAt: { $gt: startAt } }).select('tournamentId').lean(),
      ]);
      const durationMinutes = (endAt - startAt) / 60000;
      res.json({ data: {
        courtId: court._id, startAt, endAt,
        available: ['available', 'booked'].includes(court.status) && !occupied && !tournamentBlock && withinCourtHours(court, startAt, durationMinutes),
        ...(tournamentBlock ? { tournamentId: tournamentBlock.tournamentId } : {}),
      } });
    },
    getBookings: async (req, res) => {
      const privileged = isAdmin(req.user) || req.user.roles.includes('court_owner') || req.user.roles.includes('staff');
      if (!privileged) {
        const { status } = z.object({ status: z.enum(bookingStatuses).optional() }).parse(req.query);
        return list(models.bookings, { playerId: req.user._id, ...(status && { status }) }, req, res, undefined, undefined, withCourtNames);
      }

      const query = z.object({
        page: z.coerce.number().int().min(1).max(100000).default(1),
        limit: z.coerce.number().int().min(1).max(100).default(20),
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        status: z.enum(bookingStatuses).optional(),
      }).parse(req.query);
      const filter = query.status ? { status: query.status } : {};
      if (query.date) {
        const start = new Date(`${query.date}T00:00:00+08:00`);
        const end = new Date(start.getTime() + 86400000);
        filter.startAt = { $gte: start, $lt: end };
      }
      const [bookings, total] = await Promise.all([
        // A single day reads as a timeline; the undated directory shows the newest bookings first.
        models.bookings.find(filter).sort(query.date ? { startAt: 1, _id: 1 } : { startAt: -1, _id: -1 })
          .skip((query.page - 1) * query.limit).limit(query.limit).lean(),
        models.bookings.countDocuments(filter),
      ]);
      const [named, players] = await Promise.all([
        withCourtNames(bookings),
        models.users.find({ _id: { $in: bookings.map(booking => booking.playerId) } }).select('email profile.firstName profile.lastName profile.suffix').lean(),
      ]);
      const playerNames = new Map(players.map(player => [
        String(player._id),
        playerName(player.profile) || player.email,
      ]));
      res.json({
        data: named.map(booking => ({
          ...booking,
          playerName: booking.guestName || playerNames.get(String(booking.playerId)) || 'Deleted player',
        })),
        meta: { page: query.page, limit: query.limit, total },
      });
    },
    getBookingsSummary: async (req, res) => {
      const query = monthQuery.parse(req.query);
      const bookings = await models.bookings.find({
        status: { $in: activeStatuses },
        startAt: monthRange(query.month),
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
    getBookingsMembers: async (req, res) => {
      const query = z.object({
        page: z.coerce.number().int().min(1).max(100000).default(1),
        limit: z.coerce.number().int().min(1).max(100).default(20),
        q: z.string().max(100).optional(),
      }).parse(req.query);
      res.json(await memberDirectory(models, query));
    },
    getBookingsRevenue: async (req, res) => {
      res.json({ data: await revenueSummary(models, monthQuery.parse(req.query).month) });
    },
    postWalkIns: async (req, res) => {
      await get(models.courts, req.input.courtId);
      await facilityAccess(models, req.user);
      const created = await reserveCourt(models, connection, req.user, req.input, true);
      recordActivity(models, { actorId: req.user._id, targetId: created._id, targetType: 'booking', action: 'walk_in_created', reason: created.playerId ? 'Member walk-in' : `Guest walk-in: ${created.guestName ?? ''}` });
      res.status(201).json({ data: created });
    },
    postBookings: async (req, res) => {
      const bookings = await reserveCourts(models, connection, req.user, req.input.slots ?? [req.input]);
      for (const booking of bookings) {
        recordActivity(models, { actorId: req.user._id, targetId: booking._id, targetType: 'booking', action: 'booking_created' });
      }
      res.status(201).json({ data: req.input.slots ? bookings : bookings[0] });
    },
    patchBookingsById: async (req, res) => {
      const booking = await get(models.bookings, req.params.id);
      await facilityAccess(models, req.user);
      const updated = await rescheduleBooking(models, connection, booking, req.input);
      recordActivity(models, { actorId: req.user._id, targetId: updated._id, targetType: 'booking', action: 'booking_rescheduled' });
      res.json({ data: updated });
    },
    patchBookingsByIdColor: async (req, res) => {
      const booking = await get(models.bookings, req.params.id);
      await facilityAccess(models, req.user);
      booking.color = req.input.color;
      await booking.save();
      res.json({ data: booking });
    },
    transitionBooking: (action, from, to, timeField) => async (req, res) => {
      const booking = await get(models.bookings, req.params.id);
      await facilityOperationalAccess(models, req.user);
      const updated = await models.bookings.findOneAndUpdate({ _id: booking._id, status: from }, { $set: { status: to, ...(timeField ? { [timeField]: new Date() } : {}) } }, { new: true, runValidators: true });
      if (!updated) fail(409, 'CONFLICT', `Booking must be ${from} before ${action}`);
      recordActivity(models, { actorId: req.user._id, targetId: updated._id, targetType: 'booking', action: `booking_${action}` });
      res.json({ data: updated });
    },
    patchBookingsByIdCancel: async (req, res) => {
      const booking = await get(models.bookings, req.params.id);
      if (!sameId(booking.playerId, req.user._id) && !isAdmin(req.user)) {
        if (!req.user.roles.includes('staff')) fail(403, 'FORBIDDEN', 'Only the booking player or arena staff may cancel');
        await facilityOperationalAccess(models, req.user);
      }
      const updated = await cancelBooking(models, connection, req.user, booking, req.input.reason);
      recordActivity(models, { actorId: req.user._id, targetId: updated._id, targetType: 'booking', action: 'booking_cancelled', reason: req.input.reason });
      res.json({ data: updated.toObject() });
    }
  };
}
