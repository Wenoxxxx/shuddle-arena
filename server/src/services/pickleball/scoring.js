import { rulesFor } from '../scoring.js';

// Pickleball has no live scoring: results are entered once, after the match, as per-game scores.

export const PICKLEBALL_POINTS_OPTIONS = Object.freeze([11, 15, 21]);
export const PICKLEBALL_DEFAULT_SETTINGS = Object.freeze({ pointsPerGame: 11, winBy: 2, cap: null, gamesPerMatch: 1 });

const gamesToWin = gamesPerMatch => Math.ceil(gamesPerMatch / 2);
// A missing or zero cap means "win by 2, no ceiling", the usual pickleball rule.
const capOf = rules => rules.cap > 0 ? rules.cap : Infinity;

export function pickleballRulesFor(settings, round) {
  return rulesFor({ ...PICKLEBALL_DEFAULT_SETTINGS, ...settings }, round);
}

export function gameWinner(game, rules) {
  const leader = game.a > game.b ? 'A' : game.b > game.a ? 'B' : null;
  if (!leader) return null;
  const top = Math.max(game.a, game.b);
  if (top >= capOf(rules)) return leader;
  if (top >= rules.pointsPerGame && Math.abs(game.a - game.b) >= rules.winBy) return leader;
  return null;
}

/** Why a finished game score could not happen (11-10, 12-5, 9-9...), or null when it is a real final score. */
export function gameScoreError(game, rules) {
  if (![game.a, game.b].every(points => Number.isInteger(points) && points >= 0)) return 'Scores must be whole numbers, 0 or more';
  if (game.a === game.b) return 'A game cannot end in a tie';
  const high = Math.max(game.a, game.b);
  const margin = high - Math.min(game.a, game.b);
  const cap = capOf(rules);
  if (high > cap) return `Games stop at ${cap} points`;
  if (high < rules.pointsPerGame) return `The winner needs at least ${rules.pointsPerGame} points`;
  if (high === cap) return margin <= rules.winBy || high === rules.pointsPerGame ? null : `${high}-${high - margin} is not a possible final score`;
  if (margin < rules.winBy) return `A game must be won by ${rules.winBy}`;
  // The game stops on the winning rally, so past the target the lead is exactly winBy (13-11, never 12-5).
  if (high > rules.pointsPerGame && margin !== rules.winBy) {
    return `Past ${rules.pointsPerGame} a game ends at a ${rules.winBy}-point lead, so ${high}-${high - margin} is not possible`;
  }
  return null;
}

/** True when a finished game score could actually be reached (rejects 11-10, 12-5, 15-11 in an 11-point game). */
export const isValidGameScore = (game, rules) => gameScoreError(game, rules) === null;

/** Checks a whole match: every game valid, no game after the match is won, and enough games to decide it. */
export function validateNormalResult(games, settings, round) {
  if (!games.length) throw new Error('Enter the score of every game played');
  const rules = pickleballRulesFor(settings, round);
  const needed = gamesToWin(rules.gamesPerMatch);
  if (games.length > rules.gamesPerMatch) throw new Error(`Best of ${rules.gamesPerMatch} has at most ${rules.gamesPerMatch} games`);
  const wins = { A: 0, B: 0 };
  for (const [index, game] of games.entries()) {
    if (Math.max(wins.A, wins.B) === needed) throw new Error(`Game ${index + 1} was not needed: the match was already won in game ${index}`);
    const error = gameScoreError(game, rules);
    if (error) throw new Error(`Game ${index + 1}: ${error}`);
    wins[gameWinner(game, rules)] += 1;
  }
  if (Math.max(wins.A, wins.B) < needed) {
    throw new Error(`Not decided yet: a side needs ${needed} game wins. Enter game ${games.length + 1}.`);
  }
  return { winnerSide: wins.A > wins.B ? 'A' : 'B', wins };
}
