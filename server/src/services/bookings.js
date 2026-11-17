import { fail } from '../utils/http.js';
import { queueBookingRefund } from './payments.js';
export const activeStatuses = ['pending', 'confirmed', 'checked_in'];

const clockMinutes = clock => {
  const [hour, minute] = clock.split(':').map(Number);
  return hour * 60 + minute;
};

/** Courts open 08:00–22:00 (Asia/Manila) unless the court sets its own hours. */
export function withinCourtHours(court, startAt, durationMinutes) {
  const start = Math.round(((startAt.getTime() + 8 * 3600000) % 86400000) / 60000);
  return start >= clockMinutes(court.openTime ?? '08:00') && start + durationMinutes <= clockMinutes(court.closeTime ?? '22:00');
}

/** Reserve a priced slot atomically; conflicting reservations fail with 409. Walk-ins are staff-logged, confirmed, and may start now. */
export async function reserveCourt(models, connection, user, input, walkIn = false) {
  const { courtId, startAt, endAt } = input;
  const durationMinutes = (endAt - startAt) / 60000;
  if ((!walkIn && startAt <= new Date()) || !Number.isInteger(durationMinutes) || durationMinutes < 30 || durationMinutes > 480) fail(400, 'VALIDATION_ERROR', 'Book a future slot of 30–480 whole minutes');
  return connection.transaction(async session => {
    // Every contender writes the same court first. Mongo retries write conflicts,
    // so even simultaneous requests on different API instances recheck overlaps.
    const court = await models.courts.findOneAndUpdate({ _id: courtId, status: { $in: ['available', 'booked'] } }, { $inc: { bookingRevision: 1 } }, { new: true, session });
    if (!court) fail(409, 'CONFLICT', 'Court is unavailable');
    if (!await models.courts.exists({ _id: court._id, status: 'available' })) fail(409, 'CONFLICT', 'Court is unavailable');
    if (court.hourlyRate == null || court.hourlyRate < 0) fail(409, 'CONFLICT', 'Court pricing is not configured');
    if (!withinCourtHours(court, startAt, durationMinutes)) fail(409, 'CONFLICT', 'Court is closed for that time');
    const overlap = await models.bookings.exists({ courtId, status: { $in: activeStatuses }, startAt: { $lt: endAt }, endAt: { $gt: startAt } }).session(session);
    if (overlap) fail(409, 'CONFLICT', 'This court is already booked during that time');
    const tournamentBlock = await models.court_blocks.findOne({
      courtId, status: 'active', startAt: { $lt: endAt }, endAt: { $gt: startAt },
    }).session(session).lean();
    if (tournamentBlock) {
      fail(409, 'TOURNAMENT_BLOCKED', 'No courts available - tournament ongoing', {
        actionUrl: `/player/tournaments/${tournamentBlock.tournamentId}/schedule`,
      });
    }
    let who;
    if (walkIn) {
      const memberEmail = input.playerEmail?.trim();
      if (memberEmail) {
        const member = await models.users.findOne({ email: memberEmail, status: 'active' }).session(session);
        if (!member) fail(404, 'NOT_FOUND', 'No active member with that email');
        who = { playerId: member._id, notes: input.notes, status: 'confirmed', source: 'walk_in' };
      } else {
        who = { guestName: input.guestName.trim(), notes: input.notes, status: 'confirmed', source: 'walk_in' };
      }
    } else {
      who = { playerId: user._id, status: 'pending', source: 'online' };
    }
    const [created] = await models.bookings.create([{
      courtId, startAt, endAt, durationMinutes,
      amount: Math.round(court.hourlyRate * durationMinutes / 60 * 100) / 100,
      paymentStatus: 'unpaid', ...who,
    }], { session });
    if (!walkIn) await models.notifications.create([{ userId: user._id, type: 'booking', title: 'Booking requested', message: 'Your court booking is awaiting confirmation.', channel: 'in_app', related: { bookingId: created._id } }], { session });
    return created;
  });
}

/** Cancel a pending/confirmed booking and queue any paid refund in one transaction. */
export async function cancelBooking(models, connection, user, booking, reason) {
  return connection.transaction(async session => {
    const cancelled = await models.bookings.findOneAndUpdate({ _id: booking._id, status: { $in: ['pending', 'confirmed'] } }, { $set: { status: 'cancelled', cancellationReason: reason } }, { new: true, session });
    if (!cancelled) fail(409, 'CONFLICT', 'Only pending or confirmed bookings may be cancelled');
    if (cancelled.paymentStatus === 'paid') await queueBookingRefund(models, cancelled, user._id, session);
    return cancelled;
  });
}

/** Move a booking to a conflict-free slot on an active court in the same facility. */
export async function rescheduleBooking(models, connection, booking, input) {
  const { courtId, startAt, endAt } = input;
  const durationMinutes = (endAt - startAt) / 60000;
  if (startAt <= new Date() || !Number.isInteger(durationMinutes) || durationMinutes < 30 || durationMinutes > 480) {
    fail(400, 'VALIDATION_ERROR', 'Choose a future slot of 30–480 whole minutes');
  }
  return connection.transaction(async session => {
    const courtIds = [...new Set([String(booking.courtId), String(courtId)])].sort();
    const courts = new Map();
    for (const id of courtIds) {
      const court = await models.courts.findOneAndUpdate(
        { _id: id, status: { $in: ['available', 'booked'] } },
        { $inc: { bookingRevision: 1 } },
        { new: true, session },
      );
      if (!court) fail(409, 'CONFLICT', 'Court is unavailable');
      courts.set(String(court._id), court);
    }
    const court = courts.get(String(courtId));
    if (!withinCourtHours(court, startAt, durationMinutes)) fail(409, 'CONFLICT', 'Court is closed for that time');
    if (await models.bookings.exists({
      _id: { $ne: booking._id }, courtId, status: { $in: activeStatuses },
      startAt: { $lt: endAt }, endAt: { $gt: startAt },
    }).session(session)) fail(409, 'CONFLICT', 'This court is already booked during that time');

    const updated = await models.bookings.findOneAndUpdate(
      { _id: booking._id, status: { $in: ['pending', 'confirmed'] } },
      { $set: { courtId, startAt, endAt, durationMinutes } },
      { new: true, runValidators: true, session },
    );
    if (!updated) fail(409, 'CONFLICT', 'Only pending or confirmed bookings may be rescheduled');
    return updated;
  });
}
