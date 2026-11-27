// Mirrors server/src/services/pickleball/scoring.js so the result form shows the same errors the API returns.

export const POINTS_OPTIONS = [11, 15, 21];
export const GAMES_OPTIONS = [1, 3, 5];
export const gamesToWin = gamesPerMatch => Math.ceil(gamesPerMatch / 2);
// A missing, zero or 99 cap means "win by 2, no ceiling", the usual pickleball rule.
const capOf = rules => rules.cap > 0 && rules.cap < 99 ? rules.cap : Infinity;
const winBy = rules => rules.winBy ?? 2;

/** Why a finished game score could not happen (11-10, 12-5, 9-9...), or '' when it is a real final score. */
export function gameScoreError(game, rules) {
  if (![game.a, game.b].every(points => Number.isInteger(points) && points >= 0)) return 'Scores must be whole numbers, 0 or more';
  if (game.a === game.b) return 'A game cannot end in a tie';
  const high = Math.max(game.a, game.b);
  const margin = high - Math.min(game.a, game.b);
  const cap = capOf(rules);
  if (high > cap) return `Games stop at ${cap} points`;
  if (high < rules.pointsPerGame) return `The winner needs at least ${rules.pointsPerGame} points`;
  if (high === cap) return margin <= winBy(rules) || high === rules.pointsPerGame ? '' : `${high}-${high - margin} is not a possible final score`;
  if (margin < winBy(rules)) return `A game must be won by ${winBy(rules)}`;
  if (high > rules.pointsPerGame && margin !== winBy(rules)) {
    return `Past ${rules.pointsPerGame} a game ends at a ${winBy(rules)}-point lead, so ${high}-${high - margin} is not possible`;
  }
  return '';
}

/**
 * Checks entered games against the format. Returns per-game errors, a match-level error and the
 * winner ('A' or 'B') once the games decide the match. Blank games count as not entered.
 */
export function checkResult(games, rules) {
  const needed = gamesToWin(rules.gamesPerMatch);
  const wins = { A: 0, B: 0 };
  const gameErrors = games.map(() => '');
  let error = '';
  let decidedIn = 0;
  games.forEach((game, index) => {
    if (decidedIn) {
      gameErrors[index] = `Not needed: the match was won in game ${decidedIn}`;
      return;
    }
    gameErrors[index] = gameScoreError(game, rules);
    if (gameErrors[index]) return;
    wins[game.a > game.b ? 'A' : 'B'] += 1;
    if (Math.max(wins.A, wins.B) === needed) decidedIn = index + 1;
  });
  const valid = gameErrors.every(message => !message);
  if (!games.length) error = 'Enter the score of every game played';
  else if (valid && !decidedIn) error = `Not decided yet: a side needs ${needed} game wins. Enter game ${games.length + 1}.`;
  return {
    gameErrors, error, wins,
    winnerSide: valid && decidedIn ? (wins.A > wins.B ? 'A' : 'B') : null,
  };
}
