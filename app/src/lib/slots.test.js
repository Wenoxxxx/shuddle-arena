import { describe, expect, it } from 'vitest';
import { availableSlots, availableSlotsLabel } from './slots';

describe('available slots', () => {
  it('uses the server count and falls back to slotLimit minus entries', () => {
    expect(availableSlots({ slotLimit: 16, slotsRemaining: 5 })).toBe(5);
    expect(availableSlots({ slotLimit: 16, entryCount: 4 })).toBe(12);
    expect(availableSlots({ slotLimit: 8 })).toBe(8);
  });

  it('never goes below zero', () => {
    expect(availableSlots({ slotLimit: 4, entryCount: 6 })).toBe(0);
    expect(availableSlots({ slotLimit: 4, slotsRemaining: -2 })).toBe(0);
    expect(availableSlots(null)).toBe(0);
  });

  it('labels the count with the right plural and no fraction', () => {
    expect(availableSlotsLabel(5)).toBe('5 available slots');
    expect(availableSlotsLabel(1)).toBe('1 available slot');
    expect(availableSlotsLabel(0)).toBe('0 available slots');
  });
});
