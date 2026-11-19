import { rulesFor } from '../scoring.js';

// Mirrors the badminton engine's state shape (sides A/B, games [{a,b}], courtSides,
// prompt) so the umpire flow can swap engines by tournament sport.

export const PICKLEBALL_POINTS_OPTIONS = Object.freeze([11, 15, 21]);
export const PICKLEBALL_DEFAULT_SETTINGS = Object.freeze({
  pointsPerGame: 11, winBy: 2, cap: null, gamesPerMatch: 1, rallyScoring: false, timeoutsPerGame: 2,
});

const scoreKey = side => side === 'A' ? 'a' : 'b';
const opposite = side => side === 'A' ? 'B' : 'A';
const parityCourt = points => points % 2 === 0 ? 'right' : 'left';
const gamesToWin = gamesPerMatch => Math.ceil(gamesPerMatch / 2);
const id = value => value == null ? null : String(value);
// A missing or zero cap means "win by 2, no ceiling", the usual pickleball rule.
const capOf = rules => rules.cap > 0 ? rules.cap : Infinity;
const isDoubles = state => Boolean(state.courtSides.A.right);
const cloneState = state => ({
  ...state,
  games: (state.games ?? []).map(game => ({ a: game.a, b: game.b })),
  serverPlayerId: id(state.serverPlayerId),
  receiverPlayerId: id(state.receiverPlayerId),
  courtSides: Object.fromEntries(['A', 'B'].map(side => [side, {
    left: id(state.courtSides?.[side]?.left), right: id(state.courtSides?.[side]?.right),
  }])),
  timeoutsUsed: { A: state.timeoutsUsed?.A ?? 0, B: state.timeoutsUsed?.B ?? 0 },
});

export function pickleballRulesFor(settings, round) {
  return {
    ...rulesFor({ ...PICKLEBALL_DEFAULT_SETTINGS, ...settings }, round),
    timeoutsPerGame: settings.timeoutsPerGame ?? PICKLEBALL_DEFAULT_SETTINGS.timeoutsPerGame,
  };
}

export function gameWinner(game, rules) {
  const leader = game.a > game.b ? 'A' : game.b > game.a ? 'B' : null;
  if (!leader) return null;
  const top = Math.max(game.a, game.b);
  if (top >= capOf(rules)) return leader;
  if (top >= rules.pointsPerGame && Math.abs(game.a - game.b) >= rules.winBy) return leader;
  return null;
}

/** True when a finished game score could actually be reached (rejects 11-10, 15-11 in an 11-point game). */
export function isValidGameScore(game, rules) {
  if (![game.a, game.b].every(points => Number.isInteger(points) && points >= 0)) return false;
  if (!gameWinner(game, rules)) return false;
  const winner = Math.max(game.a, game.b);
  const margin = winner - Math.min(game.a, game.b);
  if (winner > capOf(rules)) return false;
  if (winner === rules.pointsPerGame) return true;
  // The game stops on the winning rally, so past the target the margin is exactly winBy (at most winBy at the cap).
  return margin === rules.winBy || (winner === capOf(rules) && margin <= rules.winBy);
}

export function createInitialScoreState({ playersA, playersB, serverSide, serverPlayerId, receiverPlayerId, rallyScoring = false }) {
  const sides = { A: playersA.map(id), B: playersB.map(id) };
  if (!['A', 'B'].includes(serverSide) || sides.A.length < 1 || sides.B.length < 1) throw new Error('Invalid coin toss sides');
  const receivingSide = opposite(serverSide);
  const server = id(serverPlayerId);
  const receiver = id(receiverPlayerId);
  if (!sides[serverSide].includes(server) || !sides[receivingSide].includes(receiver)) throw new Error('Coin toss players must belong to opposing sides');
  if (sides.A.length !== sides.B.length || sides.A.length > 2) throw new Error('Match must be singles or doubles');

  const doubles = sides.A.length === 2;
  const courtSides = {
    A: { left: sides.A[0], right: sides.A[1] ?? null },
    B: { left: sides.B[0], right: sides.B[1] ?? null },
  };
  if (doubles) {
    courtSides[serverSide] = { left: sides[serverSide].find(playerId => playerId !== server), right: server };
    courtSides[receivingSide] = { left: receiver, right: sides[receivingSide].find(playerId => playerId !== receiver) };
  }
  return {
    currentGame: 1, games: [{ a: 0, b: 0 }], gamesWonA: 0, gamesWonB: 0,
    serverSide, firstServerSide: serverSide,
    // Doubles side-out games open at 0-0-2: the first team gets only one fault before side-out.
    serverNumber: doubles && !rallyScoring ? 2 : null,
    serverPlayerId: server, receiverPlayerId: receiver,
    courtSides, rallyScoring: Boolean(rallyScoring), timeoutsUsed: { A: 0, B: 0 },
    prompt: null, matchWinnerSide: null, lastGameWinnerSide: null,
  };
}

/** Court the server serves from: score parity in singles, the server's own position in doubles. */
export function serviceCourt(state) {
  if (isDoubles(state)) {
    const positions = state.courtSides[state.serverSide];
    return positions.right === id(state.serverPlayerId) ? 'right' : 'left';
  }
  return parityCourt(state.games.at(-1)?.[scoreKey(state.serverSide)] ?? 0);
}

// Same court labelling as the badminton engine, so the serve lands diagonally.
function receiverFor(state) {
  const court = serviceCourt(state);
  const receivingSide = opposite(state.serverSide);
  if (!state.courtSides[receivingSide].right) return state.courtSides[receivingSide].left;
  return state.courtSides[receivingSide][court === 'right' ? 'left' : 'right'];
}

function swapPositions(state, side) {
  const positions = state.courtSides[side];
  state.courtSides[side] = { left: positions.right, right: positions.left };
}

function sideOut(next) {
  next.serverSide = opposite(next.serverSide);
  const positions = next.courtSides[next.serverSide];
  if (!positions.right) {
    next.serverPlayerId = positions.left;
  } else if (next.rallyScoring) {
    next.serverPlayerId = positions[parityCourt(next.games.at(-1)[scoreKey(next.serverSide)])];
  } else {
    next.serverNumber = 1;
    next.serverPlayerId = positions.right;
  }
}

/** Records who won the rally. Side-out scoring only scores for the serving side; rally scoring always scores. */
export function awardRally(state, winnerSide, settings, round) {
  if (!['A', 'B'].includes(winnerSide)) throw new Error('Choose side A or B');
  if (state.prompt) throw new Error('Resolve score prompt before adding a point');
  if (state.matchWinnerSide) throw new Error('Match already has a winner');
  const rules = pickleballRulesFor(settings, round);
  const next = cloneState(state);
  const game = next.games.at(-1);
  const servingWon = winnerSide === state.serverSide;

  if (servingWon || next.rallyScoring) game[scoreKey(winnerSide)] += 1;
  const winner = gameWinner(game, rules);
  if (winner) {
    if (winner === 'A') next.gamesWonA += 1;
    else next.gamesWonB += 1;
    next.lastGameWinnerSide = winner;
    next.prompt = Math.max(next.gamesWonA, next.gamesWonB) >= gamesToWin(rules.gamesPerMatch) ? 'match_complete' : 'next_game';
    if (next.prompt === 'match_complete') next.matchWinnerSide = winner;
    return next;
  }

  if (servingWon) {
    if (isDoubles(next)) swapPositions(next, winnerSide);
    else next.serverPlayerId = next.courtSides[winnerSide].left;
  } else if (isDoubles(next) && !next.rallyScoring && next.serverNumber === 1) {
    next.serverNumber = 2;
    next.serverPlayerId = next.courtSides[next.serverSide].left === next.serverPlayerId
      ? next.courtSides[next.serverSide].right
      : next.courtSides[next.serverSide].left;
  } else {
    sideOut(next);
  }
  next.receiverPlayerId = receiverFor(next);
  return next;
}

export const awardPoint = (state, settings, round) => awardRally(state, state.serverSide, settings, round);
export const fault = (state, settings, round) => awardRally(state, opposite(state.serverSide), settings, round);

export function callTimeout(state, side, settings, round) {
  if (!['A', 'B'].includes(side)) throw new Error('Choose side A or B');
  if (state.matchWinnerSide) throw new Error('Match already has a winner');
  const { timeoutsPerGame } = pickleballRulesFor(settings, round);
  const next = cloneState(state);
  if (next.timeoutsUsed[side] >= timeoutsPerGame) throw new Error('No timeouts left this game');
  next.timeoutsUsed[side] += 1;
  return next;
}

export function acknowledgePrompt(state) {
  if (!state.prompt) throw new Error('No score prompt to resolve');
  if (state.prompt === 'match_complete') return { ...cloneState(state), prompt: null };
  const next = cloneState(state);
  next.prompt = null;
  next.currentGame += 1;
  next.games.push({ a: 0, b: 0 });
  next.timeoutsUsed = { A: 0, B: 0 };
  // Serve alternates between games: whoever served first last game receives first now.
  next.firstServerSide = opposite(state.firstServerSide);
  next.serverSide = next.firstServerSide;
  const positions = next.courtSides[next.serverSide];
  next.serverPlayerId = positions.right ?? positions.left;
  next.serverNumber = positions.right && !next.rallyScoring ? 2 : null;
  next.receiverPlayerId = receiverFor(next);
  return next;
}

/** Score as the referee calls it: "serving-receiving-server" in side-out doubles, otherwise "serving-receiving". */
export function scoreCall(state) {
  const game = state.games.at(-1);
  const parts = [game[scoreKey(state.serverSide)], game[scoreKey(opposite(state.serverSide))]];
  if (state.serverNumber) parts.push(state.serverNumber);
  return parts.join('-');
}

export function undoState(event) {
  if (!event || !['point', 'fault', 'timeout'].includes(event.action)) throw new Error('No action available to undo');
  const before = JSON.parse(event.before);
  return before.scoreState ?? before;
}

export function validateNormalResult(games, settings, round) {
  if (!games.length) throw new Error('Enter per-game scores');
  const rules = pickleballRulesFor(settings, round);
  if (games.length > rules.gamesPerMatch) throw new Error('Too many game scores');
  if (games.some(game => !isValidGameScore(game, rules))) throw new Error('Every game needs a valid winning score (win by 2)');
  const wins = games.reduce((total, game) => ({ ...total, [gameWinner(game, rules)]: total[gameWinner(game, rules)] + 1 }), { A: 0, B: 0 });
  if (Math.max(wins.A, wins.B) !== gamesToWin(rules.gamesPerMatch)) throw new Error('Per-game scores do not decide this match');
  const winnerSide = wins.A > wins.B ? 'A' : 'B';
  if (gameWinner(games.at(-1), rules) !== winnerSide) throw new Error('Game sequence cannot continue after the match winner');
  return { winnerSide, wins };
}
