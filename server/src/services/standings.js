// Round-robin standings with BWF group ranking. Always recomputed from stored
// matches, never incremented. Ranking is fully automatic: there is no organizer
// decision, coin flip, random draw or any other random source in this module.

import { DEFAULT_WALKOVER_CREDIT, gameWinner, rulesFor } from './scoring.js';

export const TIE_BREAK_STEPS = Object.freeze(['game_difference', 'point_difference', 'points_scored']);
export const DEFAULT_TIE_BREAK = Object.freeze({ gameDifference: true, order: TIE_BREAK_STEPS });
export { DEFAULT_WALKOVER_CREDIT };
export const RANKED_BY_REGISTRATION_NOTE = 'ranked by registration order';
export const RESULT_STATUSES = Object.freeze(['completed', 'walkover']);

const idString = value => value == null ? null : String(value);
const pairKey = (left, right) => [String(left), String(right)].sort().join('|');

/** Stable key for a set of players; used to recognise the same singles player or pair across editions. */
export const championKey = playerIds => (playerIds ?? []).map(String).sort().join('|');

export function normalizeTieBreak(value) {
  const source = value ?? {};
  const seen = new Set();
  const order = (Array.isArray(source.order) ? source.order : [])
    .filter(step => TIE_BREAK_STEPS.includes(step) && !seen.has(step) && seen.add(step));
  // Missing steps keep their default relative position at the end, so every chain is complete.
  for (const step of TIE_BREAK_STEPS) if (!seen.has(step)) order.push(step);
  return { gameDifference: source.gameDifference !== false, order };
}

/** True when the match has a recorded result that standings and advancement may use. */
export function hasResult(match) {
  return RESULT_STATUSES.includes(match.status) && Boolean(match.outcomeType || match.winnerRegistrationId);
}

/**
 * Per-side games and points for one finished match, derived from the stored per-game
 * scores and the current tournament configuration.
 *  - NORMAL, RETIRED, DISQUALIFIED: the real scores stand.
 *  - WALKOVER: the configured point credit for each game needed to win.
 *  - DOUBLE_DEFAULT: both sides lose, no games or points for either.
 */
export function matchTotals(match, settings) {
  const rules = rulesFor(settings, match.round);
  const outcome = match.outcomeType ?? 'NORMAL';
  const winner = idString(match.winnerRegistrationId);
  const winnerSide = winner && winner === idString(match.entryA) ? 'A' : winner && winner === idString(match.entryB) ? 'B' : null;
  const totals = { A: { games: 0, points: 0 }, B: { games: 0, points: 0 }, winnerSide, outcome };
  if (outcome === 'DOUBLE_DEFAULT') return totals;
  if (outcome === 'WALKOVER') {
    const credit = settings.walkoverPointCredit ?? DEFAULT_WALKOVER_CREDIT;
    const needed = Math.ceil(rules.gamesPerMatch / 2);
    if (!winnerSide) return totals;
    const loserSide = winnerSide === 'A' ? 'B' : 'A';
    totals[winnerSide] = { games: needed, points: credit.winnerPoints * needed };
    totals[loserSide] = { games: 0, points: credit.loserPoints * needed };
    return totals;
  }
  for (const game of match.score?.sets ?? []) {
    totals.A.points += game.a;
    totals.B.points += game.b;
    const gameSide = gameWinner(game, rules);
    if (gameSide) totals[gameSide].games += 1;
  }
  return totals;
}

function emptyRow(entry) {
  return {
    entryId: String(entry._id),
    name: entry.name,
    team: entry.team || 'None',
    playerIds: (entry.playerIds ?? []).map(String),
    registeredAt: entry.createdAt ?? null,
    seed: entry.seed ?? null,
    defendingChampion: entry.seed != null || Boolean(entry.defendingChampion),
    played: 0, won: 0, lost: 0,
    pointsFor: 0, pointsAgainst: 0, pointDifference: 0,
    gamesWon: 0, gamesLost: 0, gameDifference: 0,
    rankedByRegistration: false,
  };
}

function stepValue(row, step) {
  if (step === 'game_difference') return row.gameDifference;
  if (step === 'point_difference') return row.pointDifference;
  return row.pointsFor;
}

/** Final deterministic fallback: defending-champion seed first, then earlier registration, then id. */
function registrationFallback(rows) {
  const ordered = [...rows].sort((left, right) => {
    if (left.defendingChampion !== right.defendingChampion) return left.defendingChampion ? -1 : 1;
    if (left.defendingChampion && left.seed != null && right.seed != null && left.seed !== right.seed) return left.seed - right.seed;
    const leftAt = left.registeredAt ? +new Date(left.registeredAt) : Number.MAX_SAFE_INTEGER;
    const rightAt = right.registeredAt ? +new Date(right.registeredAt) : Number.MAX_SAFE_INTEGER;
    if (leftAt !== rightAt) return leftAt - rightAt;
    return left.entryId.localeCompare(right.entryId);
  });
  ordered.forEach(row => { row.rankedByRegistration = true; });
  return ordered;
}

/**
 * Order rows that are level on match wins. BWF group ranking:
 *  - exactly two tied: head-to-head;
 *  - three or more: the configured steps (game difference when enabled, point difference,
 *    points scored). After any step, a group of exactly two still tied goes to head-to-head,
 *    and three or more continue with the next step.
 */
export function rankTied(rows, { steps, h2h, stepIndex = 0 }) {
  if (rows.length <= 1) return rows;
  if (rows.length === 2) {
    const winner = h2h.get(pairKey(rows[0].entryId, rows[1].entryId));
    if (winner === rows[0].entryId) return rows;
    if (winner === rows[1].entryId) return [rows[1], rows[0]];
  }
  for (let index = stepIndex; index < steps.length; index += 1) {
    const buckets = new Map();
    for (const row of rows) {
      const value = stepValue(row, steps[index]);
      if (!buckets.has(value)) buckets.set(value, []);
      buckets.get(value).push(row);
    }
    if (buckets.size > 1) {
      return [...buckets.entries()]
        .sort((left, right) => right[0] - left[0])
        .flatMap(([, bucket]) => rankTied(bucket, { steps, h2h, stepIndex: index + 1 }));
    }
  }
  return registrationFallback(rows);
}

export function activeSteps(tieBreak) {
  const config = normalizeTieBreak(tieBreak);
  return config.order.filter(step => step !== 'game_difference' || config.gameDifference);
}

/**
 * Build standings for every round-robin bracket of a category.
 * entries: [{ _id, name, team, playerIds, createdAt, seed, groupKey }]
 */
export function buildStandings({ entries, matches, tieBreak, settings }) {
  const steps = activeSteps(tieBreak);
  const groupMatches = matches.filter(match => match.stage === 'group');
  const keys = [...new Set(groupMatches.map(match => match.groupKey ?? 'A'))].sort();
  const entryById = new Map(entries.map(entry => [String(entry._id), entry]));
  return keys.map(groupKey => {
    const bracketMatches = groupMatches.filter(match => (match.groupKey ?? 'A') === groupKey);
    const memberIds = [...new Set(bracketMatches.flatMap(match => [idString(match.entryA), idString(match.entryB)]).filter(Boolean))];
    const rows = memberIds.map(entryId => emptyRow(entryById.get(entryId) ?? { _id: entryId, name: 'Entry', team: 'None' }));
    const byId = new Map(rows.map(row => [row.entryId, row]));
    const h2h = new Map();
    for (const match of bracketMatches) {
      if (!hasResult(match)) continue;
      const sideA = idString(match.entryA);
      const sideB = idString(match.entryB);
      if (!sideA || !sideB) continue;
      const totals = matchTotals(match, settings);
      const winner = totals.winnerSide === 'A' ? sideA : totals.winnerSide === 'B' ? sideB : null;
      if (winner) h2h.set(pairKey(sideA, sideB), winner);
      for (const [side, own, other] of [['A', sideA, 'B'], ['B', sideB, 'A']]) {
        const row = byId.get(own);
        row.played += 1;
        row.gamesWon += totals[side].games;
        row.gamesLost += totals[other].games;
        row.pointsFor += totals[side].points;
        row.pointsAgainst += totals[other].points;
        if (totals.winnerSide === side) row.won += 1;
        else row.lost += 1; // includes DOUBLE_DEFAULT: both sides lose
      }
    }
    for (const row of rows) {
      row.gameDifference = row.gamesWon - row.gamesLost;
      row.pointDifference = row.pointsFor - row.pointsAgainst;
    }
    const byWins = new Map();
    for (const row of rows) {
      if (!byWins.has(row.won)) byWins.set(row.won, []);
      byWins.get(row.won).push(row);
    }
    const ranked = [...byWins.entries()]
      .sort((left, right) => right[0] - left[0])
      .flatMap(([, tied]) => rankTied(tied, { steps, h2h }))
      .map((row, index) => ({ ...row, rank: index + 1 }));
    const complete = bracketMatches.length > 0
      && bracketMatches.every(match => hasResult(match) || match.status === 'cancelled');
    return {
      key: groupKey,
      label: `Bracket ${groupKey}`,
      complete,
      provisional: !complete,
      standings: ranked,
      note: ranked.some(row => row.rankedByRegistration) ? RANKED_BY_REGISTRATION_NOTE : null,
    };
  });
}
