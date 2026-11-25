import { expect, it } from 'vitest';
import { clock12, formatArenaTime } from './calendar-date';

it('formats clock values as 12-hour times', () => {
  expect(['00:00', '08:05', '12:00', '13:30', '23:59', '24:00'].map(clock12))
    .toEqual(['12:00 am', '8:05 am', '12:00 pm', '1:30 pm', '11:59 pm', '12:00 am']);
  expect(formatArenaTime('2026-11-20T05:30:00Z')).toBe('1:30 pm');
});
