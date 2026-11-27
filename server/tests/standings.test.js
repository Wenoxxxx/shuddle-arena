import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildStandings, matchTotals, rankTied, RANKED_BY_REGISTRATION_NOTE,
} from '../src/services/standings.js';
import { resultSettings } from '../src/services/results.js';
import { buildMatchResult } from '../src/services/scoring.js';

const settings = {
  pointsPerGame: 21, winBy: 2, cap: 30, gamesPerMatch: 3, roundOverrides: [],
};

const entry = (id, createdAt, extra = {}) => ({
  _id: id, name: id, team: 'None', playerIds: [id], createdAt: new Date(createdAt), ...extra,
});
const match = (id, entryA, entryB, winner, sets, extra = {}) => ({
  _id: id, stage: 'group', groupKey: 'A', entryA, entryB, round: 'Bracket A · Round 1',
  status: 'completed', outcomeType: 'NORMAL',
  winnerRegistrationId: winner, loserRegistrationId: winner === entryA ? entryB : entryA,
  score: { sets }, ...extra,
});
const rows = values => values.map(value => ({
  entryId: value.id, defendingChampion: Boolean(value.defending), seed: value.seed ?? null,
  registeredAt: new Date(value.at), gameDifference: value.gameDifference ?? 0,
  pointDifference: value.pointDifference ?? 0, pointsFor: value.pointsFor ?? 0,
}));

describe('standings — deterministic ranking chain', () => {
  it('uses head-to-head when exactly two entries are tied on wins', () => {
    const standings = buildStandings({
      entries: [entry('A', '2026-01-01'), entry('B', '2026-01-02'), entry('C', '2026-01-03'), entry('D', '2026-01-04')],
      matches: [
        match('g1', 'A', 'B', 'A', [{ a: 21, b: 10 }, { a: 21, b: 10 }]),
        match('g2', 'A', 'C', 'A', [{ a: 21, b: 19 }, { a: 21, b: 19 }]),
        match('g3', 'B', 'C', 'B', [{ a: 21, b: 0 }, { a: 21, b: 0 }]),
        match('g4', 'B', 'D', 'B', [{ a: 21, b: 5 }, { a: 21, b: 5 }]),
        match('g5', 'C', 'D', 'C', [{ a: 21, b: 5 }, { a: 21, b: 5 }]),
        match('g6', 'D', 'A', 'D', [{ a: 21, b: 5 }, { a: 21, b: 5 }]),
      ],
      settings,
    })[0];
    assert.equal(standings.standings[0].entryId, 'A');
    assert.equal(standings.standings[1].entryId, 'B');
  });

  it('uses the fixed steps for three tied entries, never head-to-head', () => {
    const entries = [entry('A', '2026-01-01'), entry('B', '2026-01-02'), entry('C', '2026-01-03')];
    const matches = [
      match('g1', 'A', 'B', 'A', [{ a: 21, b: 10 }, { a: 21, b: 10 }]),
      match('g2', 'B', 'C', 'B', [{ a: 21, b: 19 }, { a: 21, b: 19 }]),
      match('g3', 'C', 'A', 'C', [{ a: 21, b: 0 }, { a: 21, b: 0 }]),
    ];
    const standings = buildStandings({ entries, matches, settings })[0];
    assert.deepEqual(standings.standings.map(row => row.entryId), ['C', 'B', 'A']);
    assert.equal(standings.standings.every(row => row.won === 1 && row.lost === 1), true);
  });

  it('orders four tied entries by point difference and points scored', () => {
    const ranked = rankTied(rows([
      { id: 'A', at: '2026-01-01', pointDifference: 5, pointsFor: 60 },
      { id: 'B', at: '2026-01-02', pointDifference: 9, pointsFor: 50 },
      { id: 'C', at: '2026-01-03', pointDifference: 9, pointsFor: 70 },
      { id: 'D', at: '2026-01-04', pointDifference: -1, pointsFor: 40 },
    ]), { steps: ['point_difference', 'points_scored'], h2h: new Map() });
    assert.deepEqual(ranked.map(row => row.entryId), ['C', 'B', 'A', 'D']);
  });

  it('honours game difference when the step is present', () => {
    const input = rows([
      { id: 'A', at: '2026-01-01', gameDifference: -1, pointDifference: 10 },
      { id: 'B', at: '2026-01-02', gameDifference: 4, pointDifference: -5 },
      { id: 'C', at: '2026-01-03', gameDifference: 1, pointDifference: 1 },
    ]);
    const withGames = rankTied(input, { steps: ['game_difference', 'point_difference'], h2h: new Map() });
    assert.deepEqual(withGames.map(row => row.entryId), ['B', 'C', 'A']);
    const withoutGames = rankTied(input, { steps: ['point_difference'], h2h: new Map() });
    assert.deepEqual(withoutGames.map(row => row.entryId), ['A', 'C', 'B']);
  });

  it('falls back to the defending champion then earlier registration, with a visible note', () => {
    const standings = buildStandings({
      entries: [
        entry('A', '2026-02-01'),
        entry('B', '2026-01-01'),
        entry('C', '2026-03-01', { defendingChampion: true }),
        entry('D', '2026-04-01'),
      ],
      matches: [
        match('g1', 'A', 'B', 'A', [{ a: 21, b: 10 }, { a: 21, b: 10 }]),
        match('g2', 'B', 'C', 'B', [{ a: 21, b: 10 }, { a: 21, b: 10 }]),
        match('g3', 'C', 'D', 'C', [{ a: 21, b: 10 }, { a: 21, b: 10 }]),
        match('g4', 'D', 'A', 'D', [{ a: 21, b: 10 }, { a: 21, b: 10 }]),
      ],
      settings,
    })[0];
    assert.equal(standings.standings.length, 4);
    // All four are level on wins, games and points, so the defending champion comes
    // first and the rest follow registration order.
    assert.deepEqual(standings.standings.map(row => row.entryId), ['C', 'B', 'A', 'D']);
    assert.equal(standings.note, RANKED_BY_REGISTRATION_NOTE);
  });

  it('produces the same order on every run and never uses a random source', () => {
    const entries = [entry('A', '2026-01-01'), entry('B', '2026-01-02'), entry('C', '2026-01-03')];
    const matches = [
      match('g1', 'A', 'B', 'A', [{ a: 21, b: 10 }, { a: 21, b: 10 }]),
      match('g2', 'B', 'C', 'B', [{ a: 21, b: 19 }, { a: 21, b: 19 }]),
      match('g3', 'C', 'A', 'C', [{ a: 21, b: 0 }, { a: 21, b: 0 }]),
    ];
    const first = JSON.stringify(buildStandings({ entries, matches, settings })[0].standings.map(row => row.entryId));
    for (let index = 0; index < 20; index += 1) {
      assert.equal(JSON.stringify(buildStandings({ entries, matches, settings })[0].standings.map(row => row.entryId)), first);
    }
  });

  it('credits walkovers per game needed and gives double defaults no points or games', () => {
    const walkover = matchTotals({
      _id: 'w', entryA: 'A', entryB: 'B', outcomeType: 'WALKOVER', status: 'walkover',
      winnerRegistrationId: 'A', score: { sets: [] },
    }, settings);
    assert.deepEqual(walkover.A, { games: 2, points: 42 });
    assert.deepEqual(walkover.B, { games: 0, points: 0 });
    const doubleDefault = matchTotals({
      _id: 'd', entryA: 'A', entryB: 'B', outcomeType: 'DOUBLE_DEFAULT', status: 'completed',
      winnerRegistrationId: null, score: { sets: [] },
    }, settings);
    assert.deepEqual(doubleDefault.A, { games: 0, points: 0 });
    assert.deepEqual(doubleDefault.B, { games: 0, points: 0 });
  });

  describe('walkover credit by round format', () => {
    const walkoverMatch = { _id: 'w', entryA: 'A', entryB: 'B', outcomeType: 'WALKOVER', status: 'completed', round: 'Final', winnerRegistrationId: 'A', score: { sets: [] } };
    const pickleball = stage => ({
      ...resultSettings({ sport: 'pickleball' }),
      roundOverrides: [{ round: 'Final', ...stage }],
    });

    it('credits one full game per game needed at the pickleball round target', () => {
      const totals = matchTotals(walkoverMatch, pickleball({ pointsPerGame: 11, winBy: 2, cap: 99, gamesPerMatch: 1 }));
      assert.deepEqual(totals.A, { games: 1, points: 11 });
      assert.deepEqual(totals.B, { games: 0, points: 0 });
      const bestOfThree = matchTotals(walkoverMatch, pickleball({ pointsPerGame: 15, winBy: 2, cap: 99, gamesPerMatch: 3 }));
      assert.deepEqual(bestOfThree.A, { games: 2, points: 30 });
    });

    it('uses the 31-point badminton round for both the result and standings', () => {
      const badminton = {
        ...settings,
        walkoverPointCredit: { winnerPoints: 21, loserPoints: 0 },
        roundOverrides: [{ round: 'Final', pointsPerGame: 31, cap: 31, gamesPerMatch: 1 }],
      };
      const result = buildMatchResult({
        match: walkoverMatch, outcomeType: 'WALKOVER', winnerSide: 'B', round: 'Final',
        settings: badminton,
      });
      assert.deepEqual(result.resultStats.sideB, { gamesFor: 1, gamesAgainst: 0, pointsFor: 31, pointsAgainst: 0 });
      assert.deepEqual(matchTotals(walkoverMatch, badminton).A, { games: 1, points: 31 });
    });

    it('uses the point credit already recorded on a completed walkover', () => {
      const totals = matchTotals({
        ...walkoverMatch,
        resultStats: { sideA: { gamesFor: 1, pointsFor: 7 }, sideB: { gamesFor: 0, pointsFor: 1 } },
      }, pickleball({ pointsPerGame: 11, winBy: 2, cap: 99, gamesPerMatch: 1 }));
      assert.deepEqual(totals.A, { games: 1, points: 7 });
      assert.deepEqual(totals.B, { games: 0, points: 1 });
    });
  });
});
