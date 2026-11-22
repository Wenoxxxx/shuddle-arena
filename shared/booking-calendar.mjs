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

/** Toggle one hourly cell; disjoint times on the same court become separate bookings. */
export function toggleHour(court, hour, selected = []) {
  if (selected.some(item => item.courtId === court._id && item.hour === hour)) {
    return selected.filter(item => !(item.courtId === court._id && item.hour === hour));
  }
  if (court.slots[hour]?.state !== 'open') throw new Error('Choose open hours.');
  const next = [...selected, { courtId: court._id, hour }];
  const hours = next.filter(item => item.courtId === court._id).map(item => item.hour).sort((a, b) => a - b);
  let size = 1;
  for (let value = hour - 1; hours.includes(value); value--) size++;
  for (let value = hour + 1; hours.includes(value); value++) size++;
  if (size > MAX_BOOKING_HOURS) throw new Error('Choose up to eight consecutive hours.');
  if (rangesFromHours(next).length > 10) throw new Error('Choose up to 10 bookings at once.');
  return next;
}

/** Group selected hours into consecutive ranges, one booking per range. */
export function rangesFromHours(selected) {
  const byCourt = new Map();
  for (const { courtId, hour } of selected) {
    if (!byCourt.has(courtId)) byCourt.set(courtId, []);
    byCourt.get(courtId).push(hour);
  }
  const ranges = [];
  for (const [courtId, hours] of byCourt) {
    const sorted = [...hours].sort((a, b) => a - b);
    let start = sorted[0];
    for (let i = 1; i <= sorted.length; i++) {
      if (sorted[i] !== sorted[i - 1] + 1) {
        ranges.push({ courtId, start, end: sorted[i - 1] + 1 });
        start = sorted[i];
      }
    }
  }
  return ranges.sort((a, b) => String(a.courtId).localeCompare(String(b.courtId)) || a.start - b.start);
}

