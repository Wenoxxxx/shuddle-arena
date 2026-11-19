import { describe, expect, it } from 'vitest';
import { buildBracketSkeleton, nextPowerOfTwo, seedFirstRound, seedPositions } from './bracket';

describe('nextPowerOfTwo', () => {
  it('rounds up to the next power of two', () => {
    expect(nextPowerOfTwo(1)).toBe(2);
    expect(nextPowerOfTwo(2)).toBe(2);
    expect(nextPowerOfTwo(5)).toBe(8);
    expect(nextPowerOfTwo(8)).toBe(8);
    expect(nextPowerOfTwo(9)).toBe(16);
  });
});

describe('seedPositions', () => {
  it('produces standard seeding for 8', () => {
    expect(seedPositions(8)).toEqual([1, 8, 4, 5, 2, 7, 3, 6]);
  });

  it('produces standard seeding for 4', () => {
    expect(seedPositions(4)).toEqual([1, 4, 2, 3]);
  });

  it('rejects non-power-of-two sizes', () => {
    expect(() => seedPositions(6)).toThrow();
  });
});

describe('buildBracketSkeleton', () => {
  it('builds Quarterfinal -> Semifinal -> Final for 8 entries', () => {
    const rounds = buildBracketSkeleton(8);
    expect(rounds.map((r) => r.name)).toEqual(['Quarterfinals', 'Semifinals', 'Final']);
    expect(rounds[0].matches.map((m) => m.matchNumber)).toEqual(['QF1', 'QF2', 'QF3', 'QF4']);
    expect(rounds[1].matches.map((m) => m.matchNumber)).toEqual(['SF1', 'SF2']);
    expect(rounds[2].matches.map((m) => m.matchNumber)).toEqual(['F']);
  });

  it('builds a single Final for 2 entries', () => {
    const rounds = buildBracketSkeleton(2);
    expect(rounds).toHaveLength(1);
    expect(rounds[0].matches).toEqual([{ matchNumber: 'F' }]);
  });

  it('rounds odd fields up with byes in the skeleton', () => {
    const rounds = buildBracketSkeleton(6);
    expect(rounds[0].matches).toHaveLength(4);
  });
});

describe('seedFirstRound', () => {
  const entries = (seeds) => seeds.map((seed) => ({ id: `R${seed}`, seed }));

  it('pairs 1v8, 4v5, 3v6, 2v7 for seeds 1-8', () => {
    const matches = seedFirstRound(entries([1, 2, 3, 4, 5, 6, 7, 8]));
    expect(matches.map((m) => [m.topId, m.bottomId])).toEqual([
      ['R1', 'R8'],
      ['R4', 'R5'],
      ['R2', 'R7'],
      ['R3', 'R6'],
    ]);
    expect(matches[0]).toMatchObject({ round: 'Quarterfinal 1', matchNumber: 'QF1' });
  });

  it('assigns byes (null) for short fields', () => {
    const matches = seedFirstRound(entries([1, 2, 3, 4, 5, 6]));
    expect(matches).toHaveLength(4);
    const byeSides = matches.flatMap((m) => [m.topId, m.bottomId]).filter((id) => id === null);
    expect(byeSides).toHaveLength(2);
    expect(matches[0].topId).toBe('R1');
  });

  it('falls back to input order for unseeded entries', () => {
    const matches = seedFirstRound([{ id: 'A' }, { id: 'B' }]);
    expect(matches).toEqual([
      { round: 'Final', matchNumber: 'F', topId: 'A', bottomId: 'B' },
    ]);
  });
});
