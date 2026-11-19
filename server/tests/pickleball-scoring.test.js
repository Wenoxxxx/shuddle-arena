import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  acknowledgePrompt, awardPoint, awardRally, callTimeout, createInitialScoreState, fault,
  gameWinner, isValidGameScore, pickleballRulesFor, scoreCall, serviceCourt, undoState, validateNormalResult,
} from '../src/services/pickleball/scoring.js';

const rules = { pointsPerGame: 11, winBy: 2, cap: null, gamesPerMatch: 1, roundOverrides: [] };
const singles = (extra = {}) => createInitialScoreState({
  playersA: ['A1'], playersB: ['B1'], serverSide: 'A', serverPlayerId: 'A1', receiverPlayerId: 'B1', ...extra,
});
const doubles = (extra = {}) => createInitialScoreState({
  playersA: ['A1', 'A2'], playersB: ['B1', 'B2'], serverSide: 'A', serverPlayerId: 'A1', receiverPlayerId: 'B1', ...extra,
});
const repeat = (state, action, count, settings = rules) => {
  for (let i = 0; i < count; i += 1) state = action(state, settings, 'Final');
  return state;
};
const withScore = (state, a, b) => ({ ...state, games: [{ a, b }] });

describe('pickleball game and match rules', () => {
  it('plays to 11 and needs a two-point lead', () => {
    let state = withScore(singles(), 10, 10);
    state = awardPoint(state, rules, 'Final');
    assert.equal(state.games[0].a, 11);
    assert.equal(state.matchWinnerSide, null);
    state = awardPoint(state, rules, 'Final');
    assert.deepEqual(state.games[0], { a: 12, b: 10 });
    assert.equal(state.matchWinnerSide, 'A');
    assert.equal(state.prompt, 'match_complete');
  });

  it('supports 15 and 21 point games', () => {
    for (const pointsPerGame of [15, 21]) {
      const settings = { ...rules, pointsPerGame };
      const before = repeat(singles(), awardPoint, pointsPerGame - 1, settings);
      assert.equal(before.matchWinnerSide, null);
      assert.equal(awardPoint(before, settings, 'Final').matchWinnerSide, 'A');
    }
  });

  it('wins a best-of-three on the second game and alternates the first server between games', () => {
    const bestOfThree = { ...rules, gamesPerMatch: 3 };
    let state = repeat(singles(), awardPoint, 11, bestOfThree);
    assert.equal(state.prompt, 'next_game');
    state = acknowledgePrompt(state);
    assert.equal(state.currentGame, 2);
    assert.equal(state.serverSide, 'B');
    state = repeat(state, fault, 1, bestOfThree);
    state = repeat(state, awardPoint, 11, bestOfThree);
    assert.equal(state.gamesWonA, 2);
    assert.equal(state.matchWinnerSide, 'A');
  });

  it('applies round overrides and the 11-point default', () => {
    assert.equal(pickleballRulesFor({}, 'Final').pointsPerGame, 11);
    const settings = { ...rules, roundOverrides: [{ round: 'Final', pointsPerGame: 15 }] };
    assert.equal(pickleballRulesFor(settings, 'Final').pointsPerGame, 15);
    assert.equal(pickleballRulesFor(settings, 'Semifinal 1').pointsPerGame, 11);
  });

  it('decides game winners only with a two-point lead', () => {
    assert.equal(gameWinner({ a: 11, b: 10 }, rules), null);
    assert.equal(gameWinner({ a: 11, b: 9 }, rules), 'A');
    assert.equal(gameWinner({ a: 14, b: 16 }, rules), 'B');
    assert.equal(gameWinner({ a: 15, b: 14 }, { ...rules, cap: 15 }), 'A');
  });
});

describe('pickleball side-out scoring and server rotation', () => {
  it('starts doubles at 0-0-2 with the first server on the right', () => {
    const state = doubles();
    assert.equal(scoreCall(state), '0-0-2');
    assert.equal(state.serverPlayerId, 'A1');
    assert.equal(serviceCourt(state), 'right');
    assert.equal(state.receiverPlayerId, 'B1');
  });

  it('only lets the serving side score', () => {
    const state = fault(singles(), rules, 'Final');
    assert.deepEqual(state.games[0], { a: 0, b: 0 });
    assert.equal(state.serverSide, 'B');
    assert.equal(state.serverPlayerId, 'B1');
  });

  it('switches the server to the left court on odd scores and back on even ones', () => {
    let state = awardPoint(doubles(), rules, 'Final');
    assert.equal(state.serverPlayerId, 'A1');
    assert.equal(serviceCourt(state), 'left');
    assert.equal(scoreCall(state), '1-0-2');
    state = awardPoint(state, rules, 'Final');
    assert.equal(serviceCourt(state), 'right');

    let solo = awardPoint(singles(), rules, 'Final');
    assert.equal(serviceCourt(solo), 'left');
    solo = awardPoint(solo, rules, 'Final');
    assert.equal(serviceCourt(solo), 'right');
  });

  it('rotates server 1 to server 2 then sides out to the other team', () => {
    let state = fault(doubles(), rules, 'Final');
    assert.equal(state.serverSide, 'B', 'the opening 0-0-2 server faults straight to side-out');
    assert.equal(state.serverNumber, 1);
    assert.equal(state.serverPlayerId, 'B2', 'the player on the right court serves first after a side-out');
    assert.equal(scoreCall(state), '0-0-1');

    state = fault(state, rules, 'Final');
    assert.equal(state.serverSide, 'B');
    assert.equal(state.serverNumber, 2);
    assert.equal(state.serverPlayerId, 'B1');
    assert.equal(scoreCall(state), '0-0-2');

    state = fault(state, rules, 'Final');
    assert.equal(state.serverSide, 'A');
    assert.equal(state.serverNumber, 1);
    assert.equal(scoreCall(state), '0-0-1');
  });

  it('keeps the server number while the serving team keeps scoring', () => {
    let state = fault(doubles(), rules, 'Final');
    state = repeat(state, awardPoint, 3);
    assert.equal(scoreCall(state), '3-0-1');
    assert.equal(state.serverPlayerId, 'B2');
  });
});

describe('pickleball rally scoring', () => {
  it('scores every rally and drops the server number', () => {
    let state = doubles({ rallyScoring: true });
    assert.equal(state.serverNumber, null);
    assert.equal(scoreCall(state), '0-0');
    state = fault(state, rules, 'Final');
    assert.deepEqual(state.games[0], { a: 0, b: 1 });
    assert.equal(state.serverSide, 'B');
    assert.equal(scoreCall(state), '1-0');
  });

  it('serves from the court matching the new serving score after a lost rally', () => {
    const state = awardRally(doubles({ rallyScoring: true }), 'B', rules, 'Final');
    assert.equal(serviceCourt(state), 'left');
  });
});

describe('pickleball timeouts, undo and guards', () => {
  it('allows two timeouts per team per game and resets them each game', () => {
    let state = callTimeout(singles(), 'A', rules, 'Final');
    state = callTimeout(state, 'A', rules, 'Final');
    assert.throws(() => callTimeout(state, 'A', rules, 'Final'), /No timeouts left/);
    assert.equal(callTimeout(state, 'B', rules, 'Final').timeoutsUsed.B, 1);

    const bestOfThree = { ...rules, gamesPerMatch: 3 };
    state = acknowledgePrompt(repeat(state, awardPoint, 11, bestOfThree));
    assert.deepEqual(state.timeoutsUsed, { A: 0, B: 0 });
  });

  it('restores the previous state on undo', () => {
    const before = doubles();
    const after = awardPoint(before, rules, 'Final');
    const restored = undoState({ action: 'point', before: JSON.stringify({ scoreState: before }) });
    assert.deepEqual(restored, before);
    assert.notDeepEqual(restored, after);
    assert.throws(() => undoState({ action: 'start', before: '{}' }), /No action available/);
  });

  it('blocks scoring before a prompt is resolved or after the match ends', () => {
    const done = repeat(singles(), awardPoint, 11);
    assert.throws(() => awardPoint(done, rules, 'Final'), /Resolve score prompt/);
    assert.throws(() => awardRally(singles(), 'C', rules, 'Final'), /Choose side/);
  });
});

describe('pickleball result validation', () => {
  it('rejects unfinished and impossible game scores', () => {
    assert.equal(isValidGameScore({ a: 11, b: 10 }, rules), false);
    assert.equal(isValidGameScore({ a: 15, b: 11 }, rules), false);
    assert.equal(isValidGameScore({ a: 10, b: 8 }, rules), false);
    assert.equal(isValidGameScore({ a: 11, b: 9 }, rules), true);
    assert.equal(isValidGameScore({ a: 7, b: 11 }, rules), true);
    assert.equal(isValidGameScore({ a: 14, b: 12 }, rules), true);
    assert.equal(isValidGameScore({ a: 15, b: 14 }, { ...rules, cap: 15 }), true);
    assert.equal(isValidGameScore({ a: 16, b: 14 }, { ...rules, cap: 15 }), false);
  });

  it('validates whole match results', () => {
    assert.throws(() => validateNormalResult([{ a: 11, b: 10 }], rules, 'Final'), /valid winning score/);
    assert.deepEqual(validateNormalResult([{ a: 11, b: 5 }], rules, 'Final').winnerSide, 'A');

    const bestOfThree = { ...rules, gamesPerMatch: 3 };
    assert.equal(validateNormalResult([{ a: 11, b: 5 }, { a: 8, b: 11 }, { a: 9, b: 11 }], bestOfThree, 'Final').winnerSide, 'B');
    assert.throws(() => validateNormalResult([{ a: 11, b: 5 }], bestOfThree, 'Final'), /do not decide/);
    assert.throws(() => validateNormalResult([{ a: 11, b: 5 }, { a: 11, b: 5 }, { a: 5, b: 11 }], bestOfThree, 'Final'), /Too many|cannot continue|do not decide/);
  });
});
