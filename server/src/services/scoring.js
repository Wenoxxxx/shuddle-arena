const scoreKey = side => side === 'A' ? 'a' : 'b';
const opposite = side => side === 'A' ? 'B' : 'A';
const parityCourt = points => points % 2 === 0 ? 'right' : 'left';
const gamesToWin = gamesPerMatch => Math.ceil(gamesPerMatch / 2);
const id = value => value == null ? null : String(value);
export function normalizeDoublesCourts(state) {
  const { courtSides, serverSide } = state ?? {};
  if (!courtSides?.A?.right || !courtSides?.B?.right) return state;
  const receivingSide = opposite(serverSide);
  const receiving = courtSides[receivingSide];
  const court = id(courtSides[serverSide].right) === id(state.serverPlayerId) ? 'right' : 'left';
  if (id(receiving[court]) === id(state.receiverPlayerId)) return state;
  // Earlier doubles scores stored the receiving pair's courts in reverse.
  return { ...state, courtSides: { ...courtSides, [receivingSide]: { left: receiving.right, right: receiving.left } } };
}

const cloneState = state => ({
  ...state,
  games: (state.games ?? []).map(game => ({ a: game.a, b: game.b })),
  serverPlayerId: id(state.serverPlayerId),
  receiverPlayerId: id(state.receiverPlayerId),
  courtSides: Object.fromEntries(['A', 'B'].map(side => [side, {
    left: id(state.courtSides?.[side]?.left), right: id(state.courtSides?.[side]?.right),
  }])),
  ends: { ...state.ends },
});

export function rulesFor(settings, round) {
  const override = (settings.roundOverrides ?? []).find(item => item.round === round);
  return {
    pointsPerGame: override?.pointsPerGame ?? settings.pointsPerGame,
    winBy: override?.winBy ?? settings.winBy,
    cap: override?.cap ?? settings.cap,
    gamesPerMatch: override?.gamesPerMatch ?? settings.gamesPerMatch,
  };
}

export function gameWinner(game, rules) {
  if (game.a === game.b && game.a >= rules.cap) return null;
  if (game.a >= rules.cap) return 'A';
  if (game.b >= rules.cap) return 'B';
  if (Math.max(game.a, game.b) >= rules.pointsPerGame && Math.abs(game.a - game.b) >= rules.winBy) {
    return game.a > game.b ? 'A' : 'B';
  }
  return null;
}

export function createInitialScoreState({ playersA, playersB, serverSide, serverPlayerId, receiverPlayerId, endA = 'near' }) {
  const sides = { A: playersA.map(id), B: playersB.map(id) };
  if (!['A', 'B'].includes(serverSide) || sides.A.length < 1 || sides.B.length < 1) throw new Error('Invalid coin toss sides');
  const receivingSide = opposite(serverSide);
  const server = id(serverPlayerId);
  const receiver = id(receiverPlayerId);
  if (!sides[serverSide].includes(server) || !sides[receivingSide].includes(receiver)) throw new Error('Coin toss players must belong to opposing sides');
  if (sides.A.length !== sides.B.length || sides.A.length > 2) throw new Error('Match must be singles or doubles');

  const courtSides = {
    A: { left: sides.A[0], right: sides.A[1] ?? null },
    B: { left: sides.B[0], right: sides.B[1] ?? null },
  };
  if (sides.A.length === 2) {
    const partner = sides[serverSide].find(playerId => playerId !== server);
    courtSides[serverSide] = { left: partner, right: server };
    courtSides[receivingSide] = { left: sides[receivingSide].find(playerId => playerId !== receiver), right: receiver };
  }
  return {
    currentGame: 1, games: [{ a: 0, b: 0 }], gamesWonA: 0, gamesWonB: 0,
    serverSide, serverPlayerId: server, receiverPlayerId: receiver,
    courtSides, ends: { A: endA, B: endA === 'near' ? 'far' : 'near' },
    prompt: null, matchWinnerSide: null, lastGameWinnerSide: null,
    intervalCalled: false, changeEndsCalled: false,
  };
}

export function serviceCourt(state) {
  const points = state.games.at(-1)?.[scoreKey(state.serverSide)] ?? 0;
  return parityCourt(points);
}

function receiverFor(state) {
  const court = serviceCourt(state);
  const receivingSide = opposite(state.serverSide);
  if (!state.courtSides[receivingSide].right) return state.courtSides[receivingSide].left;
  return state.courtSides[receivingSide][court];
}

export function awardPoint(state, side, settings, round) {
  if (!['A', 'B'].includes(side)) throw new Error('Choose side A or B');
  if (state.prompt) throw new Error('Resolve score prompt before adding a point');
  if (state.matchWinnerSide) throw new Error('Match already has a winner');
  const rules = rulesFor(settings, round);
  const next = cloneState(normalizeDoublesCourts(state));
  const game = next.games.at(-1);
  game[scoreKey(side)] += 1;
  const winner = gameWinner(game, rules);
  if (winner) {
    if (winner === 'A') next.gamesWonA += 1;
    else next.gamesWonB += 1;
    next.lastGameWinnerSide = winner;
    if (Math.max(next.gamesWonA, next.gamesWonB) >= gamesToWin(rules.gamesPerMatch)) {
      next.matchWinnerSide = winner;
      next.prompt = 'match_complete';
    } else {
      next.prompt = 'next_game';
    }
    return next;
  }

  if (side === state.serverSide && state.courtSides.A.right && state.courtSides.B.right) {
    const positions = next.courtSides[side];
    next.courtSides[side] = { left: positions.right, right: positions.left };
  } else if (side !== state.serverSide) {
    next.serverSide = side;
    next.serverPlayerId = next.courtSides[side][parityCourt(game[scoreKey(side)])];
  }
  if (!next.courtSides.A.right) {
    next.serverPlayerId = next.courtSides[next.serverSide].left;
  }
  next.receiverPlayerId = receiverFor(next);

  const leaderPoints = Math.max(game.a, game.b);
  const threshold = Math.ceil(rules.pointsPerGame / 2);
  if (leaderPoints >= threshold && !next.intervalCalled && !next.changeEndsCalled) {
    const deciding = rules.gamesPerMatch === 1 || next.currentGame === rules.gamesPerMatch;
    next.prompt = deciding ? 'change_ends' : 'interval';
    if (deciding) next.changeEndsCalled = true;
    else next.intervalCalled = true;
  }
  return next;
}

export function acknowledgePrompt(state) {
  if (!state.prompt) throw new Error('No score prompt to resolve');
  const next = cloneState(normalizeDoublesCourts(state));
  const prompt = next.prompt;
  next.prompt = null;
  if (prompt === 'change_ends' || prompt === 'next_game') {
    next.ends = { A: next.ends.B, B: next.ends.A };
  }
  if (prompt === 'next_game') {
    next.currentGame += 1;
    next.games.push({ a: 0, b: 0 });
    next.serverSide = next.lastGameWinnerSide;
    const courtSides = next.courtSides[next.serverSide];
    next.serverPlayerId = courtSides.right ?? courtSides.left;
    next.receiverPlayerId = receiverFor(next);
    next.intervalCalled = false;
    next.changeEndsCalled = false;
  }
  return next;
}

export function undoPointState(_state, pointEvent) {
  if (!pointEvent || pointEvent.action !== 'point') throw new Error('No point available to undo');
  const before = JSON.parse(pointEvent.before);
  return normalizeDoublesCourts(before.scoreState ?? before);
}

function countWins(games, settings, round) {
  const rules = rulesFor(settings, round);
  return games.reduce((wins, game) => {
    const winner = gameWinner(game, rules);
    if (winner) wins[winner] += 1;
    return wins;
  }, { A: 0, B: 0 });
}

export const DEFAULT_WALKOVER_CREDIT = Object.freeze({ winnerPoints: 21, loserPoints: 0 });

/** Walkover points per game: the saved credit, else a full game at the round's target for pickleball, else 21-0. */
export const walkoverCredit = (settings, rules) => settings.walkoverPointCredit
  ?? (settings.sport === 'pickleball' ? { winnerPoints: rules.pointsPerGame, loserPoints: 0 } : DEFAULT_WALKOVER_CREDIT);

/**
 * Result snapshot stored on the match. WALKOVER credits the configured points for
 * each game needed to win (default 21-0 per game). DOUBLE_DEFAULT has no winner and no points.
 */
export function buildMatchResult({ match, outcomeType, winnerSide = null, scoreState = null, settings, round, reason = '' }) {
  const creditOutcome = outcomeType === 'WALKOVER'; // DISQUALIFIED keeps the real scores played
  const credit = walkoverCredit(settings, rulesFor(settings, round));
  const needed = gamesToWin(rulesFor(settings, round).gamesPerMatch);
  let scoreGames = outcomeType === 'WALKOVER' || outcomeType === 'DOUBLE_DEFAULT'
    ? []
    : scoreState?.games ?? match.score?.sets ?? [];
  let pointsA = scoreGames.reduce((total, game) => total + game.a, 0);
  let pointsB = scoreGames.reduce((total, game) => total + game.b, 0);
  let wins = countWins(scoreGames, settings, round);
  if (creditOutcome) {
    if (winnerSide) {
      pointsA = (winnerSide === 'A' ? credit.winnerPoints : credit.loserPoints) * needed;
      pointsB = (winnerSide === 'B' ? credit.winnerPoints : credit.loserPoints) * needed;
      wins = { A: winnerSide === 'A' ? needed : 0, B: winnerSide === 'B' ? needed : 0 };
    }
  }
  const sideAId = id(match.entryA);
  const sideBId = id(match.entryB);
  const finalWinner = outcomeType === 'DOUBLE_DEFAULT' ? null : winnerSide;
  return {
    score: {
      sets: scoreGames.map(game => ({ a: game.a, b: game.b })),
      walkover: creditOutcome,
      note: reason,
    },
    outcomeType,
    winnerRegistrationId: finalWinner === 'A' ? sideAId : finalWinner === 'B' ? sideBId : null,
    loserRegistrationId: finalWinner === 'A' ? sideBId : finalWinner === 'B' ? sideAId : null,
    resultStats: {
      sideA: { gamesFor: wins.A, gamesAgainst: wins.B, pointsFor: pointsA, pointsAgainst: pointsB },
      sideB: { gamesFor: wins.B, gamesAgainst: wins.A, pointsFor: pointsB, pointsAgainst: pointsA },
    },
  };
}

export function validateNormalResult(games, settings, round) {
  if (!games.length) throw new Error('Enter per-game scores');
  const rules = rulesFor(settings, round);
  if (games.length > rules.gamesPerMatch) throw new Error('Too many game scores');
  if (games.some(game => Math.max(game.a, game.b) > rules.cap)) throw new Error('Game score exceeds the configured cap');
  const wins = countWins(games, settings, round);
  if (games.some(game => !gameWinner(game, rules))) throw new Error('Every entered game needs a winner');
  const gamesNeeded = gamesToWin(rules.gamesPerMatch);
  if (Math.max(wins.A, wins.B) !== gamesNeeded) throw new Error('Per-game scores do not decide this match');
  const winnerSide = wins.A > wins.B ? 'A' : 'B';
  if (games.length !== (winnerSide === 'A' ? wins.A : wins.B) + Math.min(wins.A, wins.B)) {
    throw new Error('Game sequence cannot continue after the match winner');
  }
  return { winnerSide, wins };
}
