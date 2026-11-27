import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  gameScoreError, gameWinner, isValidGameScore, pickleballRulesFor, validateNormalResult,
} from '../src/services/pickleball/scoring.js';

const rules = { pointsPerGame: 11, winBy: 2, cap: null, gamesPerMatch: 1, roundOverrides: [] };
const bestOf = (gamesPerMatch, pointsPerGame = 11) => ({ ...rules, gamesPerMatch, pointsPerGame });

describe('pickleball game scores', () => {
  it('accepts real final scores to 11, 15 and 21', () => {
    for (const game of [{ a: 11, b: 0 }, { a: 9, b: 11 }, { a: 13, b: 11 }, { a: 20, b: 22 }]) {
      assert.ok(isValidGameScore(game, rules), `${game.a}-${game.b}`);
    }
    assert.ok(isValidGameScore({ a: 15, b: 13 }, { ...rules, pointsPerGame: 15 }));
    assert.ok(isValidGameScore({ a: 21, b: 4 }, { ...rules, pointsPerGame: 21 }));
  });

  it('explains why impossible scores are rejected', () => {
    assert.equal(gameScoreError({ a: 11, b: 10 }, rules), 'A game must be won by 2');
    assert.match(gameScoreError({ a: 12, b: 5 }, rules), /12-5 is not possible/);
    assert.equal(gameScoreError({ a: 9, b: 9 }, rules), 'A game cannot end in a tie');
    assert.equal(gameScoreError({ a: 10, b: 8 }, rules), 'The winner needs at least 11 points');
    assert.match(gameScoreError({ a: -1, b: 11 }, rules), /whole numbers/);
    assert.match(gameScoreError({ a: 11, b: 2.5 }, rules), /whole numbers/);
    assert.match(gameScoreError({ a: 11, b: 9 }, { ...rules, pointsPerGame: 15 }), /at least 15/);
  });

  it('decides a game winner only with a two-point lead', () => {
    assert.equal(gameWinner({ a: 11, b: 10 }, rules), null);
    assert.equal(gameWinner({ a: 12, b: 10 }, rules), 'A');
    assert.equal(gameWinner({ a: 9, b: 11 }, rules), 'B');
  });

  it('applies round overrides and the 11-point default', () => {
    assert.equal(pickleballRulesFor({}, 'Final').pointsPerGame, 11);
    const settings = { ...rules, roundOverrides: [{ round: 'Final', pointsPerGame: 15 }] };
    assert.equal(pickleballRulesFor(settings, 'Final').pointsPerGame, 15);
    assert.equal(pickleballRulesFor(settings, 'Semifinal 1').pointsPerGame, 11);
  });
});

describe('pickleball match results', () => {
  it('decides 2-0, 2-1 and 3-2 matches', () => {
    assert.deepEqual(validateNormalResult([{ a: 11, b: 7 }, { a: 11, b: 9 }], bestOf(3), 'Final'), { winnerSide: 'A', wins: { A: 2, B: 0 } });
    assert.equal(validateNormalResult([{ a: 11, b: 7 }, { a: 9, b: 11 }, { a: 8, b: 11 }], bestOf(3), 'Final').winnerSide, 'B');
    const five = [{ a: 11, b: 3 }, { a: 3, b: 11 }, { a: 11, b: 3 }, { a: 3, b: 11 }, { a: 13, b: 11 }];
    assert.equal(validateNormalResult(five, bestOf(5), 'Final').winnerSide, 'A');
    assert.equal(validateNormalResult([{ a: 21, b: 19 }], bestOf(1, 21), 'Final').winnerSide, 'A');
  });

  it('rejects extra games, missing deciding games and too many games', () => {
    assert.throws(() => validateNormalResult([{ a: 11, b: 3 }, { a: 11, b: 4 }, { a: 4, b: 11 }], bestOf(3), 'Final'),
      /Game 3 was not needed: the match was already won in game 2/);
    assert.throws(() => validateNormalResult([{ a: 11, b: 3 }, { a: 4, b: 11 }], bestOf(3), 'Final'), /Not decided yet: a side needs 2 game wins. Enter game 3/);
    assert.throws(() => validateNormalResult([{ a: 11, b: 3 }, { a: 11, b: 3 }], bestOf(1), 'Final'), /Best of 1 has at most 1 games/);
    assert.throws(() => validateNormalResult([], bestOf(3), 'Final'), /Enter the score of every game/);
    assert.throws(() => validateNormalResult([{ a: 11, b: 3 }, { a: 11, b: 10 }], bestOf(3), 'Final'), /Game 2: A game must be won by 2/);
  });
});
