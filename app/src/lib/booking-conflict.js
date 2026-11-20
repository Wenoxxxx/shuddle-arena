// Mirrors `activeStatuses` in server/src/services/bookings.js: these still hold the court.
const HOLDS_COURT = new Set(['pending', 'confirmed', 'checked_in']);

/** First booking that holds `courtId` during [startAt, endAt), ignoring `ignoreId`; null when the slot is free. */
export function findBookingConflict(bookings, { courtId, startAt, endAt, ignoreId }) {
  const start = new Date(startAt).getTime();
  const end = new Date(endAt).getTime();
  return bookings.find(booking => String(booking.courtId) === String(courtId)
    && String(booking._id) !== String(ignoreId)
    && HOLDS_COURT.has(booking.status)
    && new Date(booking.startAt).getTime() < end
    && new Date(booking.endAt).getTime() > start) ?? null;
}
