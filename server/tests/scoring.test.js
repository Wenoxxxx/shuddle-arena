import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  acknowledgePrompt, awardPoint, createInitialScoreState, gameWinner,
  normalizeDoublesCourts, serviceCourt, undoPointState,
} from '../src/services/scoring.js';

const rules = { pointsPerGame: 21, winBy: 2, cap: 30, gamesPerMatch: 1, roundOverrides: [] };
const singles = () => createInitialScoreState({
  playersA: ['A1'], playersB: ['B1'], serverSide: 'A', serverPlayerId: 'A1',
  receiverPlayerId: 'B1', endA: 'near',
});
function points(state, side, count, settings = rules) {
  for (let i = 0; i < count; i += 1) {
    state = awardPoint(state, side, settings, 'Final');
    if (['interval', 'change_ends'].includes(state.prompt)) state = acknowledgePrompt(state);
  }
  return state;
}

describe('pure badminton scoring rules', () => {
  it('ends a game at 21 only after a two-point lead', () => {
    let state = points(singles(), 'A', 20);
    state = points(state, 'B', 20);
    state = awardPoint(state, 'A', rules, 'Final');
    assert.equal(state.prompt, null);
    state = awardPoint(state, 'A', rules, 'Final');
    assert.equal(state.prompt, 'match_complete');
    assert.equal(state.matchWinnerSide, 'A');
  });

  it('uses 30-point cap to end a 29-all game', () => {
    const capRules = { ...rules, gamesPerMatch: 1 };
    let state = { ...singles(), games: [{ a: 29, b: 29 }] };
    state = awardPoint(state, 'A', capRules, 'Final');
    assert.equal(state.games.at(-1).a, 30);
    assert.equal(state.games.at(-1).b, 29);
    assert.equal(state.matchWinnerSide, 'A');
  });

  it('supports one game and best-of-three match wins', () => {
    const one = points(singles(), 'A', 21);
    assert.equal(one.matchWinnerSide, 'A');

    const bestOfThree = { ...rules, pointsPerGame: 1, winBy: 1, cap: 5, gamesPerMatch: 3 };
    let state = createInitialScoreState({
      playersA: ['A1'], playersB: ['B1'], serverSide: 'A', serverPlayerId: 'A1',
      receiverPlayerId: 'B1', endA: 'near',
    });
    state = awardPoint(state, 'A', bestOfThree, 'Final');
    state = acknowledgePrompt(state);
    state = awardPoint(state, 'B', bestOfThree, 'Final');
    state = acknowledgePrompt(state);
    state = awardPoint(state, 'A', bestOfThree, 'Final');
    assert.equal(state.gamesWonA, 2);
    assert.equal(state.matchWinnerSide, 'A');
    assert.equal(state.currentGame, 3);
  });

  it('prompts a change of ends at 11 in a deciding game and interval in another game', () => {
    const bestOfThree = { ...rules, gamesPerMatch: 3 };
    let deciding = {
      ...singles(), currentGame: 3, gamesWonA: 1, gamesWonB: 1,
      games: [{ a: 0, b: 0 }, { a: 0, b: 0 }, { a: 10, b: 10 }],
    };
    deciding = awardPoint(deciding, 'A', bestOfThree, 'Final');
    assert.equal(deciding.prompt, 'change_ends');
    assert.deepEqual(acknowledgePrompt(deciding).ends, { A: 'far', B: 'near' });

    let other = {
      ...singles(), currentGame: 2, gamesWonA: 1,
      games: [{ a: 21, b: 10 }, { a: 10, b: 10 }],
    };
    other = awardPoint(other, 'B', bestOfThree, 'Final');
    assert.equal(other.prompt, 'interval');
  });

  it('tracks singles service court and switches server to rally winner', () => {
    let state = singles();
    assert.equal(serviceCourt(state), 'right');
    state = points(state, 'A', 1);
    assert.equal(serviceCourt(state), 'left');
    state = awardPoint(state, 'B', rules, 'Final');
    assert.equal(state.serverSide, 'B');
    assert.equal(state.serverPlayerId, 'B1');
    assert.equal(serviceCourt(state), 'left');
  });

  it('keeps doubles server on a winning rally and selects the correct receiver', () => {
    let state = createInitialScoreState({
      playersA: ['A1', 'A2'], playersB: ['B1', 'B2'], serverSide: 'A',
      serverPlayerId: 'A1', receiverPlayerId: 'B1', endA: 'near',
    });
    assert.equal(serviceCourt(state), 'right');
    state = awardPoint(state, 'A', rules, 'Final');
    assert.equal(state.serverPlayerId, 'A1');
    assert.equal(serviceCourt(state), 'left');
    assert.equal(state.receiverPlayerId, 'B2');
    state = awardPoint(state, 'B', rules, 'Final');
    assert.equal(state.serverSide, 'B');
    assert.equal(state.serverPlayerId, 'B2');
    assert.equal(serviceCourt(state), 'left');
    assert.equal(state.receiverPlayerId, 'A1');

    state = awardPoint(state, 'B', rules, 'Final');
    assert.equal(state.serverPlayerId, 'B2');
    assert.equal(serviceCourt(state), 'right');
    assert.equal(state.receiverPlayerId, 'A2');

    state = awardPoint(state, 'A', rules, 'Final');
    assert.equal(state.serverPlayerId, 'A2');
    assert.equal(state.receiverPlayerId, 'B2');
  });

  it('resets service and records the winner across a three-game doubles match', () => {
    const settings = { ...rules, gamesPerMatch: 3 };
    let state = createInitialScoreState({
      playersA: ['A1', 'A2'], playersB: ['B1', 'B2'], serverSide: 'B',
      serverPlayerId: 'B2', receiverPlayerId: 'A2',
    });
    state = points(state, 'A', 21, settings);
    assert.equal(state.prompt, 'next_game');
    state = acknowledgePrompt(state);
    assert.equal(state.currentGame, 2);
    assert.deepEqual(state.games.at(-1), { a: 0, b: 0 });
    assert.equal(state.serverSide, 'A');
    assert.equal(state.serverPlayerId, state.courtSides.A.right);
    assert.equal(state.receiverPlayerId, state.courtSides.B.right);
    state = acknowledgePrompt(points(state, 'B', 21, settings));
    state = points(state, 'A', 21, settings);
    assert.equal(state.currentGame, 3);
    assert.equal(state.matchWinnerSide, 'A');
    assert.deepEqual(state.games, [{ a: 21, b: 0 }, { a: 0, b: 21 }, { a: 21, b: 0 }]);
  });

  it('loads and continues a saved doubles match with the old receiver positions', () => {
    const state = createInitialScoreState({
      playersA: ['A1', 'A2'], playersB: ['B1', 'B2'], serverSide: 'A',
      serverPlayerId: 'A1', receiverPlayerId: 'B1',
    });
    const legacy = { ...state, courtSides: { ...state.courtSides, B: { left: 'B1', right: 'B2' } } };
    assert.deepEqual(normalizeDoublesCourts(legacy), state);
    assert.deepEqual(awardPoint(legacy, 'A', rules, 'Final'), awardPoint(state, 'A', rules, 'Final'));
    assert.deepEqual(undoPointState(state, { action: 'point', before: JSON.stringify(legacy) }), state);
  });

  it('restores the prior state for undo without mutating event history', () => {
    const before = singles();
    const after = awardPoint(before, 'A', rules, 'Final');
    assert.deepEqual(undoPointState(after, {
      action: 'point',
      before: JSON.stringify({ scoreState: before, score: { sets: [{ a: 0, b: 0 }] } }),
    }), before);
  });

  it('declares a game winner only when target, win-by, or cap is met', () => {
    assert.equal(gameWinner({ a: 21, b: 20 }, rules), null);
    assert.equal(gameWinner({ a: 21, b: 19 }, rules), 'A');
    assert.equal(gameWinner({ a: 30, b: 29 }, rules), 'A');
  });
});
