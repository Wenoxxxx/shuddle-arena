export const HOUR = 3600000;
export const MAX_BOOKING_HOURS = 8;

export function manilaDate(now = new Date(), daysAhead = 0) {
  return new Date(+now + (8 + 24 * daysAhead) * HOUR).toISOString().slice(0, 10);
}

export function slotStart(date, hour) {
  return new Date(Date.parse(date + 'T00:00:00+08:00') + hour * HOUR);
}

export function validCalendarDate(date, now = new Date()) {
  return /^\d{4}-\d{2}-\d{2}$/.test(date) && date >= manilaDate(now) &&
    date <= manilaDate(now, 30) && Number.isFinite(+slotStart(date, 0)) && manilaDate(slotStart(date, 0)) === date;
}

export function selectHours(court, hour, previous) {
  const anchor = previous?.courtId === court._id ? previous.anchor : hour;
  const start = Math.min(anchor, hour);
  const end = Math.max(anchor, hour) + 1;
  if (end - start > MAX_BOOKING_HOURS) throw new Error('Choose up to eight consecutive hours.');
  if (court.slots.slice(start, end).some(slot => slot.state !== 'open')) throw new Error('Choose consecutive open hours.');
  return { courtId: court._id, anchor, start, end };
}

