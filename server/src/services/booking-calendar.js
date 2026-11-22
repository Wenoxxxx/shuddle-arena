import { HOUR, slotStart } from '../../../shared/booking-calendar.mjs';
import { activeStatuses, withinCourtHours } from './bookings.js';

export function calendarCourts(date, courts, bookings, blocks, sport, now = new Date()) {
  const overlapping = (records, id, start, end) => records.find(record =>
    String(record.courtId) === String(id) && record.startAt < end && record.endAt > start);
  return courts.filter(court => !sport || court.sport === sport).map(court => {
    const slots = Array.from({ length: 24 }, (_, hour) => {
      const start = slotStart(date, hour);
      const end = new Date(+start + HOUR);
      if (!withinCourtHours(court, start, 60)) return { state: 'closed' };
      if (start <= now) return { state: 'past' };
      const block = overlapping(blocks, court._id, start, end);
      if (block?.tournamentId) return { state: 'tournament', tournamentId: block.tournamentId };
      if (block || court.status !== 'available' || court.hourlyRate == null) return { state: 'closed' };
      if (overlapping(bookings, court._id, start, end)) return { state: 'booked' };
      return { state: 'open' };
    });
    return { _id: court._id, name: court.name, sport: court.sport, type: court.type, hourlyRate: court.hourlyRate,
      openTime: court.openTime || '08:00', closeTime: court.closeTime || '22:00', slots };
  });
}

export async function readCalendar(models, date, sport) {
  const window = { startAt: { $lt: slotStart(date, 24) }, endAt: { $gt: slotStart(date, 0) } };
  const [courts, bookings, blocks] = await Promise.all([
    models.courts.find({ status: { $in: ['available', 'booked'] } }).select('name sport type hourlyRate openTime closeTime status').sort({ courtNumber: 1, _id: 1 }).lean(),
    models.bookings.find({ ...window, status: { $in: activeStatuses } }).select('courtId startAt endAt').lean(),
    models.court_blocks.find({ ...window, status: 'active' }).select('courtId startAt endAt tournamentId').lean(),
  ]);
  return calendarCourts(date, courts, bookings, blocks, sport);
}

