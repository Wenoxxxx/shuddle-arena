import { expect, test } from 'vitest';
import { arrivalNote, checkInQueue } from './check-in-queue';

const now = Date.parse('2026-11-25T08:00:00Z');
const at = minutes => new Date(now + minutes * 60000).toISOString();
const booking = (status, start, end = start + 60) => ({ status, startAt: at(start), endAt: at(end) });

test('keeps open arrivals and overdue check-outs, in start order', () => {
  const later = booking('pending', 60);
  const late = booking('confirmed', -10);
  const overtime = booking('checked_in', -90);
  const dropped = [booking('confirmed', -90), ...['completed', 'cancelled', 'no_show'].map(status => booking(status, 10))];
  expect(checkInQueue([later, ...dropped, late, overtime], now)).toEqual([overtime, late, later]);
});

test('notes arrival timing', () => {
  expect(arrivalNote(booking('pending', 31), now)).toBeNull();
  expect(arrivalNote(booking('pending', 30), now)).toEqual({ text: 'In 30 min', overdue: false });
  expect(arrivalNote(booking('confirmed', 0), now)).toEqual({ text: 'Starting now', overdue: false });
  expect(arrivalNote(booking('confirmed', -5.5), now)).toEqual({ text: '5 min late', overdue: true });
  expect(arrivalNote(booking('checked_in', -5), now)).toBeNull();
  expect(arrivalNote(booking('checked_in', -90), now)).toEqual({ text: 'Time is up', overdue: true });
});
