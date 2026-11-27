const time = value => new Date(value).getTime();

/** Bookings still needing staff today, earliest first. Checked-in players stay listed past their end time until checked out. */
export const checkInQueue = (bookings, now) => bookings
  .filter(({ status, endAt }) => status === 'checked_in' || (['pending', 'confirmed'].includes(status) && time(endAt) >= now))
  .sort((a, b) => time(a.startAt) - time(b.startAt));

/** Timing note for a queued booking, or null when it needs no attention yet. */
export function arrivalNote({ status, startAt, endAt }, now) {
  if (status === 'checked_in') return time(endAt) < now ? { text: 'Time is up', overdue: true } : null;
  const minutes = Math.trunc((time(startAt) - now) / 60000);
  if (minutes < 0) return { text: `${-minutes} min late`, overdue: true };
  if (minutes === 0) return { text: 'Starting now', overdue: false };
  return minutes <= 30 ? { text: `In ${minutes} min`, overdue: false } : null;
}
