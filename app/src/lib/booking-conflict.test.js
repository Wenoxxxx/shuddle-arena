import { describe, expect, it } from 'vitest';
import { findBookingConflict } from './booking-conflict';

const at = time => `2026-11-20T${time}:00`;
const existing = { _id: 'b1', courtId: 'c1', status: 'confirmed', startAt: at('07:00'), endAt: at('08:00') };

describe('findBookingConflict', () => {
  it('flags an overlapping slot on the same court', () => {
    expect(findBookingConflict([existing], { courtId: 'c1', startAt: at('07:00'), endAt: at('08:00') })).toBe(existing);
    expect(findBookingConflict([existing], { courtId: 'c1', startAt: at('07:30'), endAt: at('08:30') })).toBe(existing);
    expect(findBookingConflict([existing], { courtId: 'c1', startAt: at('06:00'), endAt: at('09:00') })).toBe(existing);
  });

  it('allows back-to-back slots, other courts, and released bookings', () => {
    expect(findBookingConflict([existing], { courtId: 'c1', startAt: at('08:00'), endAt: at('09:00') })).toBeNull();
    expect(findBookingConflict([existing], { courtId: 'c1', startAt: at('06:00'), endAt: at('07:00') })).toBeNull();
    expect(findBookingConflict([existing], { courtId: 'c2', startAt: at('07:00'), endAt: at('08:00') })).toBeNull();
    for (const status of ['cancelled', 'no_show', 'completed']) {
      expect(findBookingConflict([{ ...existing, status }], { courtId: 'c1', startAt: at('07:00'), endAt: at('08:00') })).toBeNull();
    }
  });

  it('ignores the booking being rescheduled', () => {
    expect(findBookingConflict([existing], { courtId: 'c1', startAt: at('07:30'), endAt: at('08:30'), ignoreId: 'b1' })).toBeNull();
  });
});
