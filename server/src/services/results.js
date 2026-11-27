import { entryDisplayParts } from './entries.js';
import { runGuestRetentionJobs } from './guest-documents.js';
import { stageRules } from './category-formats.js';
// Standings, knockout advancement, placements and tournament completion.
//
// Everything here is recomputed from the stored matches of a category; nothing is
// incremented. Every result-changing transaction bumps `tournament_categories.resultsRevision`
// inside the same MongoDB transaction, so two concurrent recalculations of one category
// write-conflict and the driver retries the loser on fresh data. No code path uses randomness.

import { fail, isAdmin, sameId } from '../utils/http.js';
import { tournamentAccess } from '../middleware/authorization.js';
import { recordActivity } from './activity.js';
import { buildMatchResult } from './scoring.js';
import { assignQualifierSlots } from './bracket.js';
import { sportOf } from './sports.js';
import { buildStandings, hasResult } from './standings.js';
import { DEFAULT_SCORING_SETTINGS, detectScheduleConflicts } from './scheduling.js';
import { notificationRecipients } from './entries.js';

const idString = value => value == null ? null : String(value);
const SIDES = ['A', 'B'];
const VIEWABLE_TOURNAMENTS = ['open', 'closed', 'ongoing', 'completed'];

export const qualifierLabel = (groupKey, rank) => `Bracket ${groupKey} - Top ${rank}`;
export const qualifierSlotLabel = slot => `Qualifier slot ${slot}`;
const sourceLabel = source => source.qualifierSlot
  ? qualifierSlotLabel(source.qualifierSlot) : qualifierLabel(source.group, source.rank);

export function resultSettings(tournament) {
  const settings = tournament?.scoringSettings ?? {};
  const sport = sportOf(tournament);
  return {
    ...DEFAULT_SCORING_SETTINGS,
    ...settings,
    sport,
    roundOverrides: settings.roundOverrides ?? [],
  };
}

export function categoryLabel(category) {
  return [
    { mens: "Men's", womens: "Women's", mixed: 'Mixed' }[category.gender] ?? category.gender,
    category.type === 'doubles' ? 'Doubles' : 'Singles',
    category.ageGroup, category.levelLabel,
  ].filter(Boolean).join(' ');
}

/** A match that has started, has scores or has a result. Changing its participants needs a reset. */
export function matchHasProgress(match) {
  return ['live', 'completed', 'walkover'].includes(match.status)
    || (match.score?.sets ?? []).length > 0
    || Boolean(match.scoreState)
    || Boolean(match.defaultDueAt);
}

function parseSource(match, side) {
  const qualifierSlot = match[`sourceQualifier${side}`];
  if (qualifierSlot) return { qualifierSlot };
  const group = match[`sourceGroup${side}`];
  const rank = match[`sourceRank${side}`];
  if (group && rank) return { group, rank };
  const parsed = /^(?:Group|Bracket) ([A-Z]+)(?: #| - Top )(\d+)$/.exec(match[`label${side}`] ?? '');
  return parsed ? { group: parsed[1], rank: Number(parsed[2]) } : null;
}

const knockoutOrder = (left, right) => (left.roundNo ?? 0) - (right.roundNo ?? 0) || (left.position ?? 0) - (right.position ?? 0);

/** G1, G2... for every playable knockout match. Stored numbers win; older draws are numbered here. */
export function gameNumbers(knockout) {
  const numbers = new Map();
  let next = 0;
  for (const match of [...knockout].sort(knockoutOrder)) {
    if (match.status === 'bye' && !match.gameNumber) continue;
    next = Math.max(next + 1, match.gameNumber ?? 0);
    numbers.set(String(match._id), match.gameNumber ?? next);
  }
  return numbers;
}

function sideLabel(entry) {
  if (!entry) return 'TBD';
  return `${entry.name}${entry.team && entry.team !== 'None' ? ` · ${entry.team}` : ''}`;
}

/**
 * Pure planner. Given the stored state of one category, compute what the stored state
 * should be: standings, knockout slots, automatic walkovers for disqualified entries,
 * placements and the set of entries that are out.
 *
 * `frozen` holds match ids that must keep their current participants and result
 * (used when the caller chose not to reset started downstream matches).
 */
export function planCategory({ category, matches, entries, settings, frozen = new Set() }) {
  const virtual = matches.map(match => ({ ...match }));
  const entryById = new Map(entries.map(entry => [String(entry._id), entry]));
  const disqualified = new Set(entries.filter(entry => entry.status === 'disqualified').map(entry => String(entry._id)));
  // Withdrawn entries forfeit their unplayed matches only after a manager confirmed the walkover list.
  const withdrawn = new Set(entries.filter(entry => ['withdrawn', 'cancelled'].includes(entry.status)
    && entry.withdrawal?.walkoversConfirmedAt).map(entry => String(entry._id)));
  const forfeits = new Set([...disqualified, ...withdrawn]);
  const changes = new Map();
  const affected = [];
  const resolved = [];

  const change = (match, set = {}, { unset = [], reset = false, resultEvent = null } = {}) => {
    Object.assign(match, set);
    for (const key of unset) delete match[key];
    const key = String(match._id);
    const current = changes.get(key) ?? { set: {}, unset: new Set(), reset: false, resultEvent: null };
    Object.assign(current.set, set);
    for (const field of unset) { current.unset.add(field); delete current.set[field]; }
    for (const field of Object.keys(set)) current.unset.delete(field);
    current.reset ||= reset;
    current.resultEvent = resultEvent ?? current.resultEvent;
    changes.set(key, current);
  };

  const disqualificationResult = match => {
    if (match.status !== 'scheduled' || matchHasProgress(match) || frozen.has(String(match._id))) return;
    const sideA = idString(match.entryA);
    const sideB = idString(match.entryB);
    if (!sideA || !sideB) return;
    const outA = forfeits.has(sideA);
    const outB = forfeits.has(sideB);
    if (!outA && !outB) return;
    const outcomeType = outA && outB ? 'DOUBLE_DEFAULT' : 'WALKOVER';
    const winnerSide = outcomeType === 'DOUBLE_DEFAULT' ? null : outA ? 'B' : 'A';
    const forfeiting = outA ? sideA : sideB;
    const result = buildMatchResult({
      match, outcomeType, winnerSide, settings, round: match.round,
      reason: withdrawn.has(forfeiting) ? 'Opponent withdrew' : 'Opponent disqualified',
    });
    change(match, {
      status: 'completed', outcomeType, score: result.score,
      winnerRegistrationId: result.winnerRegistrationId, loserRegistrationId: result.loserRegistrationId,
      resultStats: result.resultStats,
    }, { resultEvent: outcomeType === 'DOUBLE_DEFAULT' ? 'double_default' : 'walkover' });
  };

  // 1. Group stage: disqualification walkovers, then standings from stored results.
  for (const match of virtual.filter(item => item.stage === 'group')) disqualificationResult(match);
  const knockout = virtual.filter(match => match.stage === 'knockout').sort(knockoutOrder);
  const format = category.format === 'group_then_knockout' && !knockout.length && virtual.some(match => match.stage === 'group')
    ? 'round_robin' : category.format;
  const brackets = ['single_elimination', 'double_elimination'].includes(format) ? [] : buildStandings({
    entries, matches: virtual, settings,
  });
  const qualifyPer = format === 'group_then_knockout' ? (category.qualifyPerGroup ?? 1) : 0;
  const qualifiers = new Map();
  for (const bracket of brackets) {
    for (const row of bracket.standings) {
      row.qualified = bracket.complete && row.rank <= qualifyPer;
      if (row.qualified) qualifiers.set(`${bracket.key}:${row.rank}`, row.entryId);
    }
  }
  const firstRound = knockout.filter(match => match.roundNo === 1);
  const usesRankedSlots = firstRound.some(match => match.sourceQualifierA || match.sourceQualifierB);
  const rankedSlots = usesRankedSlots && brackets.length && brackets.every(bracket => bracket.complete)
    ? assignQualifierSlots(brackets, firstRound.length * 2) : new Map();

  // 2. Knockout: resolve every slot in round order, from qualifiers or from the feeder match.
  const at = new Map(knockout.map(match => [`${match.roundNo}:${match.position}`, match]));
  const outcome = new Map(); // matchId -> { entry, void }
  const loserOutcome = new Map(); // same, for double-elimination losers-bracket feeds
  for (const match of knockout) {
    const key = String(match._id);
    const isFrozen = frozen.has(key);
    const desired = {};
    for (const side of SIDES) {
      const sourceMatch = idString(match[`sourceMatch${side}`]);
      if (sourceMatch) {
        const taken = match[`sourceTake${side}`] === 'loser' ? loserOutcome : outcome;
        desired[side] = { ...(taken.get(sourceMatch) ?? { entry: null, void: false }), source: null };
        continue;
      }
      const feeder = match.roundNo > 1
        ? at.get(`${match.roundNo - 1}:${side === 'A' ? match.position * 2 - 1 : match.position * 2}`)
        : null;
      if (feeder) {
        desired[side] = { ...(outcome.get(String(feeder._id)) ?? { entry: null, void: false }), source: null };
        continue;
      }
      const source = parseSource(match, side);
      if (source) {
        const entry = source.qualifierSlot ? rankedSlots.get(source.qualifierSlot) : qualifiers.get(`${source.group}:${source.rank}`);
        desired[side] = { entry: entry ?? null, void: false, source };
      } else {
        const stored = idString(match[`entry${side}`]);
        desired[side] = { entry: stored, void: !stored, source: null };
      }
    }

    const changed = SIDES.some(side => desired[side].entry !== idString(match[`entry${side}`]));
    if (changed && !isFrozen) {
      if (matchHasProgress(match) && match.status !== 'bye') {
        affected.push({ ...match });
        change(match, {
          status: 'scheduled', outcomeType: null, winnerRegistrationId: null, loserRegistrationId: null,
          score: { sets: [], walkover: false, note: '' }, activeUmpireAssignmentId: null,
          defaultDueAt: null, defaultAbsentSide: null, youreNextNotifiedAt: null,
        }, { unset: ['scoreState', 'resultStats'], reset: true });
      }
      const set = {};
      for (const side of SIDES) {
        const entryId = desired[side].entry;
        set[`entry${side}`] = entryId;
        set[`label${side}`] = entryId ? sideLabel(entryById.get(entryId))
          : desired[side].source ? sourceLabel(desired[side].source) : 'TBD';
        if (desired[side].source?.group) {
          set[`sourceGroup${side}`] = desired[side].source.group;
          set[`sourceRank${side}`] = desired[side].source.rank;
        }
      }
      set.registrationIds = [set.entryA, set.entryB].filter(Boolean);
      if (SIDES.some(side => desired[side].entry && desired[side].entry !== idString(match[`entry${side}`]))) {
        set.youreNextNotifiedAt = null;
        resolved.push(key);
      }
      change(match, set);
    }

    // A side that can never be filled (draw-time bye or a double default upstream) makes this a bye.
    if (!isFrozen && !matchHasProgress(match)) {
      const voidCount = SIDES.filter(side => desired[side].void).length;
      const status = voidCount > 0 ? 'bye' : 'scheduled';
      if (match.status !== status && ['bye', 'scheduled'].includes(match.status)) change(match, { status });
    }
    disqualificationResult(match);

    if (match.status === 'bye') {
      const live = SIDES.find(side => !desired[side].void);
      outcome.set(key, live ? { entry: idString(match[`entry${live}`]), void: false } : { entry: null, void: true });
      loserOutcome.set(key, { entry: null, void: true });
    } else if (hasResult(match)) {
      outcome.set(key, match.outcomeType === 'DOUBLE_DEFAULT' || !match.winnerRegistrationId
        ? { entry: null, void: true }
        : { entry: idString(match.winnerRegistrationId), void: false });
      loserOutcome.set(key, match.loserRegistrationId
        ? { entry: idString(match.loserRegistrationId), void: false }
        : { entry: null, void: true });
    } else {
      outcome.set(key, { entry: null, void: false });
      loserOutcome.set(key, { entry: null, void: false });
    }
  }

  // 3. Placements.
  let placements = null;
  const final = knockout.at(-1);
  if (final) {
    const championId = final.status === 'bye' ? outcome.get(String(final._id))?.entry : hasResult(final) ? idString(final.winnerRegistrationId) : null;
    const finalDone = (final.status === 'bye' && championId) || hasResult(final);
    if (finalDone) {
      const runnerUpId = final.status === 'bye' ? null : idString(final.loserRegistrationId);
      const semis = knockout.filter(match => match.roundNo === final.roundNo - 1 && hasResult(match));
      const thirds = semis.flatMap(match => match.outcomeType === 'DOUBLE_DEFAULT'
        ? [idString(match.entryA), idString(match.entryB)]
        : [idString(match.loserRegistrationId)]).filter(Boolean);
      placements = {
        source: 'knockout', championId: championId ?? null, runnerUpId, thirdIds: thirds,
        order: [
          ...(championId ? [{ rank: 1, entryId: championId }] : []),
          ...(runnerUpId ? [{ rank: 2, entryId: runnerUpId }] : []),
          ...thirds.map(entryId => ({ rank: 3, entryId })),
        ],
      };
    }
  } else if (format === 'round_robin' && brackets.length === 1 && brackets[0].complete) {
    const rows = brackets[0].standings;
    placements = {
      source: 'standings', championId: rows[0]?.entryId ?? null, runnerUpId: rows[1]?.entryId ?? null,
      thirdIds: rows[2] ? [rows[2].entryId] : [],
      order: rows.map(row => ({ rank: row.rank, entryId: row.entryId })),
    };
  }

  // 4. Entries that are out (eliminated, disqualified or finished).
  const out = new Set(disqualified);
  // A double-elimination winners-bracket loss drops to the losers bracket instead of eliminating.
  const secondChance = new Set(knockout.flatMap(match => SIDES
    .filter(side => match[`sourceTake${side}`] === 'loser').map(side => idString(match[`sourceMatch${side}`]))));
  for (const match of knockout) {
    if (!hasResult(match)) continue;
    if (secondChance.has(String(match._id)) && match.outcomeType !== 'DOUBLE_DEFAULT') continue;
    if (match.outcomeType === 'DOUBLE_DEFAULT') {
      for (const side of SIDES) if (match[`entry${side}`]) out.add(idString(match[`entry${side}`]));
    } else if (match.loserRegistrationId) {
      out.add(idString(match.loserRegistrationId));
    }
  }
  for (const bracket of brackets) {
    if (!bracket.complete) continue;
    for (const row of bracket.standings) {
      if (!row.qualified) out.add(row.entryId);
    }
  }
  if (placements) for (const entry of entries) out.add(String(entry._id));

  return { format, brackets, knockout, placements, out, affected, resolved, changes, qualifiers };
}

async function loadEntries(models, entryIds, session) {
  const ids = [...new Set(entryIds.filter(Boolean).map(String))];
  if (!ids.length) return [];
  const registrations = await models.tournament_registrations.find({ _id: { $in: ids } })
    .select('_id playerIds guests teamName seed createdAt status categoryId withdrawal').session(session ?? null).lean();
  const playerIds = [...new Set(registrations.flatMap(entry => entry.playerIds.map(String)))];
  const users = await models.users.find({ _id: { $in: playerIds } })
    .select('_id profile.firstName profile.lastName profile.suffix profile.team').session(session ?? null).lean();
  const usersById = new Map(users.map(user => [String(user._id), user]));
  return registrations.map(entry => {
    const display = entryDisplayParts(entry, usersById);
    return {
      _id: entry._id, playerIds: entry.playerIds.map(String), createdAt: entry.createdAt, seed: entry.seed ?? null,
      status: entry.status, categoryId: entry.categoryId, withdrawal: entry.withdrawal ?? null,
      name: display.name,
      team: display.team,
      hasGuests: display.hasGuests,
    };
  });
}

async function loadCategoryState(models, categoryId, session) {
  const category = await models.tournament_categories.findById(categoryId).session(session ?? null).lean();
  if (!category) return null;
  const [tournament, matches] = await Promise.all([
    models.tournaments.findById(category.tournamentId).session(session ?? null).lean(),
    models.matches.find({ categoryId }).session(session ?? null).lean(),
  ]);
  const entries = await loadEntries(models, matches.flatMap(match => [match.entryA, match.entryB]), session);
  return { category, tournament, matches, entries, settings: { ...resultSettings(tournament), roundOverrides: matches.map(match => ({ round: match.round, ...stageRules(category, tournament, match) })) } };
}

function describeMatch(match, numbers) {
  return {
    matchId: String(match._id), gameNumber: numbers?.get(String(match._id)) ?? match.gameNumber ?? null,
    round: match.round, matchNumber: match.matchNumber, status: match.status,
    labelA: match.labelA ?? 'TBD', labelB: match.labelB ?? 'TBD',
    score: (match.score?.sets ?? []).map(game => `${game.a}-${game.b}`).join(', '),
  };
}

function placementsDocument(placements, entries, previous, at) {
  if (!placements) return null;
  const byId = new Map(entries.map(entry => [String(entry._id), entry]));
  const champion = byId.get(placements.championId ?? '');
  const runnerUp = byId.get(placements.runnerUpId ?? '');
  const sameChampion = previous?.championRegistrationId && sameId(previous.championRegistrationId, placements.championId);
  return {
    completedAt: sameChampion && previous.completedAt ? previous.completedAt : at,
    source: placements.source,
    championRegistrationId: placements.championId ?? null,
    championPlayerIds: champion?.playerIds ?? [],
    championName: champion?.name ?? '',
    championTeam: champion?.team ?? 'None',
    runnerUpRegistrationId: placements.runnerUpId ?? null,
    runnerUpPlayerIds: runnerUp?.playerIds ?? [],
    runnerUpName: runnerUp?.name ?? '',
    runnerUpTeam: runnerUp?.team ?? 'None',
    thirdRegistrationIds: placements.thirdIds,
    thirdNames: placements.thirdIds.map(entryId => byId.get(entryId)?.name ?? 'Entry'),
    placementOrder: placements.order.map(item => ({
      rank: item.rank, registrationId: item.entryId,
      name: byId.get(item.entryId)?.name ?? 'Entry', team: byId.get(item.entryId)?.team ?? 'None',
    })),
  };
}

const placementsKey = results => results ? JSON.stringify({
  champion: idString(results.championRegistrationId), runnerUp: idString(results.runnerUpRegistrationId),
  thirds: (results.thirdRegistrationIds ?? []).map(String),
  order: (results.placementOrder ?? []).map(item => `${item.rank}:${item.registrationId}`),
}) : 'none';

async function notify(models, userIds, { title, message, related, actionUrl, type = 'match' }, session) {
  const unique = await notificationRecipients(models, userIds, session);
  if (!unique.length) return;
  await models.notifications.create(unique.map(userId => ({
    userId, type, channel: 'in_app', title, message, related, actionUrl,
  })), { session, ordered: true });
}

const manilaTime = value => new Intl.DateTimeFormat('en-PH', {
  timeZone: 'Asia/Manila', dateStyle: 'medium', timeStyle: 'short',
}).format(value);

/**
 * Recompute one category inside the caller's transaction and write the differences.
 * mode:
 *  - 'skip'  (automatic paths): started downstream matches are left untouched.
 *  - 'block' (score correction): fail with DOWNSTREAM_STARTED listing what would be cleared.
 *  - 'reset' (correction confirmed): clear those matches and continue.
 */
export async function recalculateCategory(models, session, categoryId, { mode = 'skip', actorId = null, at = new Date() } = {}) {
  const bumped = await models.tournament_categories.findOneAndUpdate(
    { _id: categoryId, drawStatus: 'locked' }, { $inc: { resultsRevision: 1 } }, { new: true, session },
  ).lean();
  if (!bumped) return null;
  const state = await loadCategoryState(models, categoryId, session);
  let plan = planCategory(state);
  const numbers = gameNumbers(plan.knockout);
  if (plan.affected.length) {
    if (mode === 'block') {
      fail(409, 'DOWNSTREAM_STARTED', 'This correction changes later knockout matches that have already started or have scores. Confirm "reset downstream matches" to clear them.', {
        matches: plan.affected.map(match => describeMatch(match, numbers)),
      });
    }
    if (mode === 'skip') plan = planCategory({ ...state, frozen: new Set(plan.affected.map(match => String(match._id))) });
  }
  const original = new Map(state.matches.map(match => [String(match._id), match]));
  const tournamentId = state.category.tournamentId;
  const audits = [];
  for (const [matchId, change] of plan.changes) {
    const before = original.get(matchId);
    const update = {};
    if (Object.keys(change.set).length) update.$set = change.set;
    if (change.unset.size) update.$unset = Object.fromEntries([...change.unset].map(field => [field, 1]));
    const sequence = (before.scoreSequence ?? 0) + 1;
    const scoreEvent = change.reset ? 'correction' : change.resultEvent;
    if (scoreEvent) update.$inc = { scoreSequence: 1 };
    await models.matches.updateOne({ _id: matchId }, update, { session, runValidators: true });
    if (scoreEvent && actorId) {
      await models.score_events.create([{
        matchId, sequence, actorId, umpireAssignmentId: null, action: scoreEvent,
        before: JSON.stringify({ status: before.status, score: before.score ?? null, outcomeType: before.outcomeType ?? null }),
        after: JSON.stringify({ ...change.set, reset: change.reset }), createdAt: at,
      }], { session });
    }
    audits.push({
      actorId, targetId: before._id, targetType: 'match',
      action: change.reset ? 'match_reset_downstream' : scoreEvent ? 'match_result_automatic' : 'knockout_slot_updated',
      reason: change.reset ? 'Reset after an upstream score correction' : scoreEvent ? 'Disqualified entry: unplayed match becomes a walkover' : 'Automatic advancement',
      before: JSON.stringify({ entryA: before.entryA ?? null, entryB: before.entryB ?? null, status: before.status, score: before.score ?? null, winner: before.winnerRegistrationId ?? null }),
      after: JSON.stringify(change.set), createdAt: at,
    });
  }

  const previousResults = state.category.results ?? null;
  const nextResults = placementsDocument(plan.placements, state.entries, previousResults, at);
  const resultsChanged = placementsKey(previousResults) !== placementsKey(nextResults);
  if (resultsChanged) {
    await models.tournament_categories.updateOne(
      { _id: categoryId },
      nextResults ? { $set: { results: nextResults } } : { $unset: { results: 1 } },
      { session, runValidators: true },
    );
    audits.push({
      actorId, targetId: state.category._id, targetType: 'tournament_category',
      action: nextResults ? 'category_results_recorded' : 'category_results_cleared',
      reason: nextResults ? 'Category final placements stored' : 'Category placements cleared after correction',
      before: JSON.stringify(previousResults), after: JSON.stringify(nextResults), createdAt: at,
    });
  }
  if (audits.length) await models.admin_audit.create(audits, { session, ordered: true });

  // Notifications are part of the transaction so they only exist for committed results.
  const entryById = new Map(state.entries.map(entry => [String(entry._id), entry]));
  const published = Boolean(state.tournament?.schedulePublishedAt);
  const courts = published ? await models.tournament_courts.find({ tournamentId }).select('_id courtListingId name').session(session).lean() : [];
  const courtName = courtId => courts.find(court => sameId(court.courtListingId ?? court._id, courtId))?.name ?? 'Court';
  for (const matchId of plan.resolved) {
    const match = plan.knockout.find(item => String(item._id) === matchId);
    if (!match || match.status !== 'scheduled') continue;
    for (const [side, other] of [['A', 'B'], ['B', 'A']]) {
      const own = entryById.get(idString(match[`entry${side}`]));
      if (!own) continue;
      const opponent = entryById.get(idString(match[`entry${other}`]));
      const when = published && match.scheduledAt ? ` · ${courtName(match.courtId)}, ${manilaTime(match.scheduledAt)} (Manila)` : '';
      await notify(models, own.playerIds, {
        title: 'Your next match',
        message: `${categoryLabel(state.category)} ${match.round} (G${numbers.get(matchId) ?? '?'}): vs ${opponent ? sideLabel(opponent) : 'opponent to be decided'}${when}.`,
        related: { tournamentId, matchId: match._id },
        actionUrl: `/player/tournaments/${tournamentId}/draw?categoryId=${state.category._id}&tab=bracket`,
      }, session);
    }
  }
  for (const match of plan.affected) {
    const players = [match.entryA, match.entryB].flatMap(entryId => entryById.get(idString(entryId))?.playerIds ?? []);
    await notify(models, players, {
      title: 'Match result reset',
      message: `${categoryLabel(state.category)} ${match.round}: an earlier score correction changed this match, so its result was cleared.`,
      related: { tournamentId, matchId: match._id },
      actionUrl: `/player/tournaments/${tournamentId}/draw?categoryId=${state.category._id}&tab=bracket`,
    }, session);
  }
  if (resultsChanged && nextResults && !previousResults) {
    await notify(models, state.entries.flatMap(entry => entry.playerIds), {
      type: 'tournament', title: 'Final results',
      message: `${categoryLabel(state.category)}: champion ${nextResults.championName || 'to be confirmed'}${nextResults.championTeam !== 'None' ? ` (${nextResults.championTeam})` : ''}.`,
      related: { tournamentId },
      actionUrl: `/player/tournaments/${tournamentId}/draw?categoryId=${state.category._id}&tab=results`,
    }, session);
  }
  return {
    tournamentId, categoryId: state.category._id, resolved: plan.resolved,
    reset: plan.affected.map(match => describeMatch(match, numbers)),
    completed: Boolean(nextResults), changed: plan.changes.size,
  };
}

/** After commit: re-run schedule conflict checks for newly resolved knockout matches and tell managers. */
export async function afterRecalculation(models, outcome) {
  if (!outcome?.resolved?.length) return [];
  try {
    const tournament = await models.tournaments.findById(outcome.tournamentId).lean();
    const [matches, courts] = await Promise.all([
      models.matches.find({ tournamentId: outcome.tournamentId }).lean(),
      models.tournament_courts.find({ tournamentId: outcome.tournamentId }).lean(),
    ]);
    const resolved = new Set(outcome.resolved);
    const conflicts = (await detectScheduleConflicts(models, outcome.tournamentId, matches, courts, tournament))
      .filter(item => resolved.has(String(item.matchId)) || resolved.has(String(item.otherMatchId)));
    if (conflicts.length) {
      const managers = await models.tournament_organizers.find({ tournamentId: outcome.tournamentId, status: { $ne: 'revoked' } }).select('userId').lean();
      await notify(models, managers.map(manager => manager.userId), {
        type: 'schedule_change', title: 'New schedule conflicts',
        message: `${tournament.name}: ${conflicts.length} schedule conflict${conflicts.length === 1 ? '' : 's'} after knockout slots were filled. Review the schedule.`,
        related: { tournamentId: outcome.tournamentId },
        actionUrl: `/organizer/schedule?tournament=${outcome.tournamentId}`,
      });
      recordActivity(models, {
        actorId: null, targetId: outcome.tournamentId, targetType: 'tournament', action: 'schedule_conflicts_after_advancement',
        after: JSON.stringify(conflicts.map(item => ({ type: item.type, matchId: item.matchId, otherMatchId: item.otherMatchId ?? null }))),
      });
    }
    return conflicts;
  } catch {
    return [];
  }
}

/** Entry ids (of the given registrations) that are out of their category, computed automatically. */
export async function entriesOut(models, registrations, session) {
  const byCategory = new Map();
  for (const entry of registrations) {
    if (!entry.categoryId) continue;
    const key = String(entry.categoryId);
    if (!byCategory.has(key)) byCategory.set(key, []);
    byCategory.get(key).push(String(entry._id));
  }
  const out = new Set();
  for (const categoryId of byCategory.keys()) {
    const state = await loadCategoryState(models, categoryId, session);
    if (!state || state.category.drawStatus !== 'locked' || !state.matches.length) continue;
    const plan = planCategory(state);
    for (const entryId of byCategory.get(categoryId)) if (plan.out.has(entryId)) out.add(entryId);
  }
  for (const entry of registrations) if (entry.status === 'disqualified') out.add(String(entry._id));
  return out;
}

async function managerOf(models, user, tournamentId) {
  // No user means a signed-out guest on the public read-only view.
  if (!user) return false;
  if (isAdmin(user)) return true;
  if (!user.roles.includes('tournament_organizer')) return false;
  return Boolean(await models.tournament_organizers.exists({ tournamentId, userId: user._id, status: { $ne: 'revoked' } }));
}

function publicStanding(row, viewerId, manager) {
  const base = {
    rank: row.rank, name: row.name, team: row.team, played: row.played, won: row.won, lost: row.lost,
    pointsFor: row.pointsFor, pointsAgainst: row.pointsAgainst, pointDifference: row.pointDifference,
    gamesWon: row.gamesWon, gamesLost: row.gamesLost, gameDifference: row.gameDifference,
    qualified: Boolean(row.qualified), rankedByRegistration: row.rankedByRegistration,
    mine: Boolean(viewerId && row.playerIds.includes(viewerId)),
  };
  return manager ? { ...base, entryId: row.entryId } : base;
}

export function createResultsService(models, connection, { now = () => new Date() } = {}) {
  async function categoryView(user, tournamentId, categoryId) {
    const manager = await managerOf(models, user, tournamentId);
    const tournament = await models.tournaments.findById(tournamentId).lean();
    if (!tournament || (!manager && !VIEWABLE_TOURNAMENTS.includes(tournament.status))) fail(404, 'NOT_FOUND', 'Tournament not found');
    const category = await models.tournament_categories.findOne({ _id: categoryId, tournamentId }).lean();
    if (!category || (!manager && category.drawStatus !== 'locked')) fail(404, 'NOT_FOUND', 'Locked draw not found');
    const state = await loadCategoryState(models, categoryId);
    const plan = planCategory(state);
    const viewerId = user ? String(user._id) : null;
    const entryById = new Map(state.entries.map(entry => [String(entry._id), entry]));
    const numbers = gameNumbers(plan.knockout);
    const showSchedule = manager || Boolean(tournament.schedulePublishedAt);
    const courts = showSchedule ? await models.tournament_courts.find({ tournamentId }).select('_id courtListingId name').lean() : [];
    const courtName = courtId => courts.find(court => sameId(court.courtListingId ?? court._id, courtId))?.name ?? null;
    const stored = state.matches.filter(match => match.stage === 'knockout').sort(knockoutOrder);
    const at = new Map(stored.map(match => [`${match.roundNo}:${match.position}`, match]));

    const sideView = (match, side) => {
      const entry = entryById.get(idString(match[`entry${side}`]));
      // Double elimination names its feeders; other knockouts are fed by bracket position.
      const sourceMatch = idString(match[`sourceMatch${side}`]);
      const take = match[`sourceTake${side}`] === 'loser' ? 'Loser' : 'Winner';
      const feeder = sourceMatch ? stored.find(item => String(item._id) === sourceMatch) : match.roundNo > 1
        ? at.get(`${match.roundNo - 1}:${side === 'A' ? match.position * 2 - 1 : match.position * 2}`)
        : null;
      let placeholder = null;
      let bye = false;
      if (!entry) {
        const source = parseSource(match, side);
        if (feeder?.status === 'bye' && sourceMatch) {
          // A double-elimination bye passes on its one pending side (e.g. "Loser of G2"); none left means a real bye.
          const pending = take === 'Winner' && [feeder.labelA, feeder.labelB].find(label => label && !['TBD', 'BYE'].includes(label));
          if (pending) placeholder = pending;
          else bye = true;
        } else if (feeder?.status === 'bye') {
          const feederSide = SIDES.find(item => feeder[`entry${item}`] || parseSource(feeder, item));
          const feederSource = feederSide ? parseSource(feeder, feederSide) : null;
          placeholder = feederSource ? sourceLabel(feederSource) : feederSide ? feeder[`label${feederSide}`] : 'BYE';
        } else if (feeder) {
          placeholder = feeder.outcomeType === 'DOUBLE_DEFAULT' ? 'No entry (double default)' : `${take} of G${numbers.get(String(feeder._id)) ?? '?'}`;
        } else if (source) {
          placeholder = sourceLabel(source);
        } else {
          bye = true;
        }
      }
      return {
        ...(manager && entry ? { entryId: String(entry._id) } : {}),
        name: entry?.name ?? null, team: entry?.team ?? null,
        label: entry ? entry.name : bye ? 'BYE' : placeholder,
        placeholder: !entry && !bye, bye,
        mine: Boolean(viewerId && entry?.playerIds.includes(viewerId)),
        winner: Boolean(entry && hasResult(match) && sameId(match.winnerRegistrationId, entry._id))
          || Boolean(entry && match.status === 'bye'),
      };
    };

    const rounds = [];
    for (const match of stored) {
      let round = rounds.find(item => item.roundNo === match.roundNo);
      if (!round) rounds.push(round = { roundNo: match.roundNo, name: match.round, ...(match.bracket ? { bracket: match.bracket } : {}), matches: [] });
      round.matches.push({
        id: String(match._id), position: match.position, gameNumber: numbers.get(String(match._id)) ?? null,
        status: match.status, outcomeType: match.outcomeType ?? null,
        sides: [sideView(match, 'A'), sideView(match, 'B')],
        games: (match.score?.sets ?? []).map(game => ({ a: game.a, b: game.b })),
        currentGame: match.status === 'live' ? match.scoreState?.currentGame ?? null : null,
        court: showSchedule && match.scheduledAt ? courtName(match.courtId) : null,
        scheduledAt: showSchedule ? match.scheduledAt ?? null : null,
        ...(manager ? { scoreSequence: match.scoreSequence ?? 0 } : {}),
      });
    }
    const results = category.results ?? null;
    const entryView = registrationId => {
      const entry = entryById.get(idString(registrationId));
      return entry ? { name: entry.name, team: entry.team, mine: Boolean(viewerId && entry.playerIds.includes(viewerId)) } : null;
    };
    return {
      tournament: {
        id: String(tournament._id), name: tournament.name, status: tournament.status, sport: sportOf(tournament),
        schedulePublishedAt: tournament.schedulePublishedAt ?? null, resultsLockedAt: tournament.resultsLockedAt ?? null,
      },
      category: {
        id: String(category._id), label: categoryLabel(category), format: plan.format,
        qualifyPerGroup: category.qualifyPerGroup ?? 1, drawStatus: category.drawStatus ?? null,
        completedAt: results?.completedAt ?? null,
      },
      brackets: plan.brackets.map(bracket => ({
        key: bracket.key, label: bracket.label, complete: bracket.complete, provisional: bracket.provisional,
        note: bracket.note, standings: bracket.standings.map(row => publicStanding(row, viewerId, manager)),
      })),
      knockout: { rounds, champion: results?.championRegistrationId ? entryView(results.championRegistrationId) : null },
      placements: results ? {
        completedAt: results.completedAt,
        champion: entryView(results.championRegistrationId),
        runnerUp: entryView(results.runnerUpRegistrationId),
        third: (results.thirdRegistrationIds ?? []).map(entryView).filter(Boolean),
        order: (results.placementOrder ?? []).map(item => ({ rank: item.rank, ...entryView(item.registrationId) })),
      } : null,
      manager,
      resultsRevision: category.resultsRevision ?? 0,
    };
  }

  return {
    categoryView,

    /** Viewable tournaments of one sport for the signed-out guest page; public fields only. */
    guestTournaments: async (sport) => {
      // Tournaments created before the sport field are badminton.
      const filter = { status: { $in: VIEWABLE_TOURNAMENTS }, sport: sport === 'badminton' ? { $in: ['badminton', null] } : sport };
      // shortcut: newest 50 with no paging, add paging once a sport has more than that.
      const tournaments = await models.tournaments.find(filter).sort({ startsAt: -1, _id: -1 }).limit(50)
        .select('_id name status venue startsAt endsAt').lean();
      return tournaments.map(item => ({
        id: String(item._id), name: item.name, status: item.status, venue: item.venue ?? null,
        startsAt: item.startsAt ?? null, endsAt: item.endsAt ?? null,
      }));
    },

    tournamentResults: async (user, tournamentId) => {
      const manager = await managerOf(models, user, tournamentId);
      const tournament = await models.tournaments.findById(tournamentId).lean();
      if (!tournament || (!manager && !VIEWABLE_TOURNAMENTS.includes(tournament.status))) fail(404, 'NOT_FOUND', 'Tournament not found');
      const categories = await models.tournament_categories.find({ tournamentId }).sort({ createdAt: 1, _id: 1 }).lean();
      return {
        tournament: {
          id: String(tournament._id), name: tournament.name, status: tournament.status, sport: sportOf(tournament),
          completedAt: tournament.completedAt ?? null, resultsLockedAt: tournament.resultsLockedAt ?? null,
        },
        manager,
        categories: categories.filter(category => manager || category.drawStatus === 'locked').map(category => ({
          id: String(category._id), label: categoryLabel(category), format: category.format,
          drawStatus: category.drawStatus ?? null, completed: Boolean(category.results?.completedAt),
          completedAt: category.results?.completedAt ?? null,
          champion: category.results?.championName ? { name: category.results.championName, team: category.results.championTeam } : null,
          runnerUp: category.results?.runnerUpName ? { name: category.results.runnerUpName, team: category.results.runnerUpTeam } : null,
          third: category.results?.thirdNames ?? [],
        })),
      };
    },

    /** Champions per category, readable by the next edition of a tournament for defending-champion seeding. */
    champions: async (user, tournamentId) => {
      await tournamentAccess(models, user, tournamentId);
      const categories = await models.tournament_categories.find({ tournamentId, 'results.championRegistrationId': { $ne: null } }).lean();
      return categories.map(category => ({
        categoryId: String(category._id), type: category.type, gender: category.gender,
        ageGroup: category.ageGroup ?? '', levelLabel: category.levelLabel ?? '',
        championPlayerIds: (category.results.championPlayerIds ?? []).map(String),
        championName: category.results.championName, championTeam: category.results.championTeam,
        completedAt: category.results.completedAt,
      }));
    },

    complete: async (user, tournamentId, { confirm = false } = {}) => {
      const tournament = await tournamentAccess(models, user, tournamentId);
      if (tournament.status === 'completed') fail(409, 'CONFLICT', 'Tournament is already completed');
      if (!['closed', 'ongoing'].includes(tournament.status)) fail(409, 'CONFLICT', 'Only closed or ongoing tournaments can be completed');
      const categories = await models.tournament_categories.find({ tournamentId }).lean();
      const unfinished = categories.filter(category => !category.results?.completedAt).map(category => ({
        id: String(category._id), label: categoryLabel(category),
        reason: category.drawStatus === 'locked' ? 'Results not final' : 'Draw not locked',
      }));
      const live = await models.matches.exists({ tournamentId, status: 'live' });
      if (live) fail(409, 'CONFLICT', 'A match is still live. Finish or record it before completing the tournament.');
      if (unfinished.length && !confirm) {
        fail(409, 'CONFIRMATION_REQUIRED', `${unfinished.length} categor${unfinished.length === 1 ? 'y is' : 'ies are'} not finished. Confirm to complete anyway.`, { unfinished });
      }
      const at = now();
      await connection.transaction(async session => {
        const updated = await models.tournaments.updateOne(
          { _id: tournamentId, status: tournament.status },
          { $set: { status: 'completed', completedAt: at, resultsLockedAt: at } }, { session },
        );
        if (!updated.modifiedCount) fail(409, 'CONFLICT', 'Tournament changed; reload and retry');
        const entries = await models.tournament_registrations.find({ tournamentId, status: { $in: ['active', 'disqualified'] } })
          .select('playerIds').session(session).lean();
        await notify(models, entries.flatMap(entry => entry.playerIds), {
          type: 'tournament', title: 'Final results published',
          message: `${tournament.name} is complete. Final placements are now available.`,
          related: { tournamentId }, actionUrl: `/player/tournaments/${tournamentId}`,
        }, session);
        await models.admin_audit.create([{
          actorId: user._id, targetId: tournament._id, targetType: 'tournament', action: 'tournament_completed',
          reason: unfinished.length ? 'Completed with unfinished categories (confirmed)' : 'All categories completed',
          before: JSON.stringify({ status: tournament.status }),
          after: JSON.stringify({ status: 'completed', completedAt: at, unfinished }), createdAt: at,
        }], { session });
      });
      await runGuestRetentionJobs({ models, connection, now: at });
      return { status: 'completed', completedAt: at, resultsLockedAt: at, unfinished };
    },

    /** Delete guest documents past the retention window. Runs on every completion. */
    guestRetention: async ({ now: at, config } = {}) =>
      runGuestRetentionJobs({ models, connection, config, now: at }),

    disqualify: async (user, tournamentId, categoryId, entryId, { confirm = false, reason = '' } = {}) => {
      const tournament = await tournamentAccess(models, user, tournamentId);
      if (tournament.resultsLockedAt) fail(409, 'RESULTS_LOCKED', 'Results are locked because the tournament is completed');
      const entry = await models.tournament_registrations.findOne({ _id: entryId, tournamentId, categoryId, status: 'active' }).lean();
      if (!entry) fail(404, 'NOT_FOUND', 'Active entry not found in this category');
      const matches = await models.matches.find({ categoryId, registrationIds: entry._id }).lean();
      if (matches.some(match => match.status === 'live')) fail(409, 'CONFLICT', 'Finish or record the live match of this entry first');
      const unplayed = matches.filter(match => match.status === 'scheduled' && !matchHasProgress(match) && match.entryA && match.entryB);
      if (!confirm) {
        fail(409, 'CONFIRMATION_REQUIRED', 'Disqualifying keeps played results. Unplayed matches become walkovers for the opponents, including later knockout matches once their slots resolve.', {
          matches: unplayed.map(match => describeMatch(match)),
        });
      }
      const at = now();
      const outcome = await connection.transaction(async session => {
        const updated = await models.tournament_registrations.updateOne(
          { _id: entry._id, status: 'active' }, { $set: { status: 'disqualified' } }, { session },
        );
        if (!updated.modifiedCount) fail(409, 'CONFLICT', 'Entry changed; reload and retry');
        await models.admin_audit.create([{
          actorId: user._id, targetId: entry._id, targetType: 'registration', action: 'entry_disqualified',
          reason: reason || 'Disqualified by tournament manager',
          before: JSON.stringify({ status: 'active' }),
          after: JSON.stringify({ status: 'disqualified', walkovers: unplayed.map(match => String(match._id)) }), createdAt: at,
        }], { session });
        await notify(models, entry.playerIds, {
          type: 'tournament', title: 'Entry disqualified',
          message: `Your entry was disqualified${reason ? `: ${reason}` : ''}. Played results stand; remaining matches are walkovers for your opponents.`,
          related: { tournamentId, registrationId: entry._id }, actionUrl: `/player/tournaments/${tournamentId}`,
        }, session);
        return recalculateCategory(models, session, categoryId, { mode: 'skip', actorId: user._id, at });
      });
      const conflicts = await afterRecalculation(models, outcome);
      return { status: 'disqualified', walkovers: unplayed.length, conflicts };
    },

  };
}
