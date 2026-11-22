import test from 'node:test';
import assert from 'node:assert/strict';
import { calendarCourts } from '../src/services/booking-calendar.js';
import { manilaDate, rangesFromHours, selectHours, slotStart, toggleHour, validCalendarDate } from '../../shared/booking-calendar.mjs';

const date = '2026-11-22';
const now = slotStart(date, 8);
const courts = Array.from({ length: 7 }, (_, i) => ({
  _id: String(i), sport: i % 2 ? 'pickleball' : 'badminton', status: 'available', hourlyRate: 450,
}));
const interval = (start, end) => ({ courtId: '0', startAt: slotStart(date, start), endAt: slotStart(date, end) });

test('Manila midnight, month rollover and inclusive calendar date limits', () => {
  assert.equal(slotStart(date, 0).toISOString(), '2026-11-21T16:00:00.000Z');
  assert.equal(manilaDate(new Date('2026-11-21T16:00Z')), date);
  for (const value of [date, '2026-12-22']) assert.equal(validCalendarDate(value, now), true);
  for (const value of ['2026-11-21', '2026-12-23', '2026-11-31', '2026-12-00', '']) assert.equal(validCalendarDate(value, now), false);
});

test('matrix follows inventory, sport, hours, court closures, overlapping bookings and tournament blocks', () => {
  const inventory = [...courts, { ...courts[0], _id: 'closed', status: 'booked' }];
  const matrix = calendarCourts(date, inventory, [interval(9.5, 10.5)], [{ ...interval(11, 12), tournamentId: 'cup' }], undefined, now);
  assert.equal(matrix.length, inventory.length);
  assert.deepEqual(matrix[0].slots.slice(7, 13).map(slot => slot.state), ['closed', 'past', 'booked', 'booked', 'tournament', 'open']);
  assert.equal(matrix[0].slots[11].tournamentId, 'cup');
  assert.equal(matrix.at(-1).slots[13].state, 'closed');
  assert.deepEqual(calendarCourts(date, courts, [], [], 'pickleball', now).map(court => court._id), ['1','3','5']);
});

test('selection respects gaps, maximum duration, reverse order and a change of court', () => {
  const [court, other] = calendarCourts(date, courts, [interval(18, 19)], [], undefined, now);
  const first = selectHours(court, 10);
  assert.equal(selectHours(court, 17, first).end, 18);
  assert.throws(() => selectHours(court, 18, first), /eight/);
  assert.throws(() => selectHours(court, 19, selectHours(court, 17)), /open/);
  assert.equal(selectHours(court, 9, first).start, 9);
  assert.deepEqual(selectHours(other, 15, first), { courtId: '1', anchor: 15, start: 15, end: 16 });
});

test('calendar-only selection toggles disjoint times on the same court', () => {
  const [court] = calendarCourts(date, courts, [interval(18, 19)], [], undefined, now);
  let selected = toggleHour(court, 13, []);
  selected = toggleHour(court, 14, selected);
  selected = toggleHour(court, 16, selected);
  assert.deepEqual(rangesFromHours(selected), [
    { courtId: court._id, start: 13, end: 15 },
    { courtId: court._id, start: 16, end: 17 },
  ]);
  selected = toggleHour(court, 13, selected);
  assert.deepEqual(rangesFromHours(selected), [
    { courtId: court._id, start: 14, end: 15 },
    { courtId: court._id, start: 16, end: 17 },
  ]);
  assert.throws(() => toggleHour(court, 18, selected), /open/);
});
