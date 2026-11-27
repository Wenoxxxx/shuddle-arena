import { describe, expect, it } from 'vitest';
import { initialFormats } from './category-formats';
import { formatOptionsFor, initialFormatsFor, isEliminationOnly, presetsFor, sportLabel, sportOf } from './sports';

describe('sport helpers', () => {
  it('labels sports for display, falling back to badminton', () => {
    expect(sportLabel('pickleball')).toBe('Pickleball');
    expect(sportLabel(undefined)).toBe('Badminton');
  });

  it('treats tournaments without a sport as badminton', () => {
    expect(sportOf({})).toBe('badminton');
    expect(sportOf({ sport: 'pickleball' })).toBe('pickleball');
  });

  it('defaults pickleball categories to one game to 11, win by 2', () => {
    expect(initialFormatsFor('badminton')).toBe(initialFormats);
    expect(initialFormatsFor('pickleball').knockout).toMatchObject({ pointsPerGame: 11, winBy: 2, gamesPerMatch: 1 });
  });

  it('only offers 11, 15 and 21 point pickleball presets', () => {
    const points = new Set(presetsFor('pickleball').map(preset => preset.format.pointsPerGame));
    expect([...points].sort((a, b) => a - b)).toEqual([11, 15, 21]);
    expect(presetsFor('pickleball').every(preset => preset.format.winBy === 2)).toBe(true);
  });

  it('offers double elimination for pickleball only', () => {
    const values = sport => formatOptionsFor(sport).map(option => option.value);
    expect(values('pickleball')).toContain('double_elimination');
    expect(values('badminton')).not.toContain('double_elimination');
    expect(isEliminationOnly('double_elimination')).toBe(true);
    expect(isEliminationOnly('round_robin')).toBe(false);
  });

  it('offers one round-robin bracket format in both sports', () => {
    for (const sport of ['badminton', 'pickleball']) {
      const values = formatOptionsFor(sport).map(option => option.value);
      expect(values).toContain('group_then_knockout');
      expect(values).not.toContain('round_robin');
    }
  });
});
