import { deletedUserIds } from './deleted-users.js';
import { playerName, rosterName } from '../../../shared/player-name.mjs';
import { stageRules } from './category-formats.js';
import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { fail, sameId } from '../utils/http.js';
import { redactSecrets } from '../utils/redact.js';
import { tournamentAccess } from '../middleware/authorization.js';
import { manilaDateTime, manilaDayKey, nextManilaMidnight } from './manila-time.js';
import { awardPoint, acknowledgePrompt, buildMatchResult, createInitialScoreState, undoPointState, normalizeDoublesCourts, validateNormalResult, gameWinner as badmintonGameWinner, rulesFor as badmintonRulesFor } from './scoring.js';
import { gameWinner as pickleballGameWinner, pickleballRulesFor } from './pickleball/scoring.js';
import { feeders } from './schedule-plan.js';
import { categoryLabel, afterRecalculation, entriesOut, recalculateCategory } from './results.js';
import { assertLiveScoring, hasLiveScoring, pickleballEngine, sportOf } from './sports.js';
import { emitLiveScore } from './live-scores.js';
import { buildUmpireCodeEmail, deliverTournamentEmail } from './tournament-mail.js';

const ACTIVE_ENTRIES = ['active', 'approved', 'payment_submitted'];
const EARLY_START_MINUTES = 5;
const OPEN_ASSIGNMENT_STATUSES = ['invited', 'accepted', 'active'];
const normalizedName = value => String(value ?? '').trim().normalize('NFKC').replace(/\s+/g, ' ').toLocaleLowerCase();
const idString = value => value == null ? null : String(value);
const hashCode = (salt, code) => createHash('sha256').update(`${salt}:${code}`).digest('hex');
const newCode = () => String(randomInt(0, 1000000)).padStart(6, '0');
const dateRange = day => [manilaDateTime(day, '00:00'), nextManilaMidnight(manilaDateTime(day, '00:00'))];
const snapshots = value => JSON.stringify(redactSecrets(value ?? null));
/** Matches only while the score sequence is unchanged, so a repeated or stale write fails instead of applying twice. */
export const sequenceFilter = sequence => sequence === 0
  ? { $or: [{ scoreSequence: 0 }, { scoreSequence: { $exists: false } }] }
  : { scoreSequence: sequence };
const intervalsOverlap = (a, b) => +a.startAt < +b.endAt && +a.endAt > +b.startAt;

const tournamentSettings = tournament => {
  const settings = tournament.scoringSettings ?? {};
  return {
    pointsPerGame: settings.pointsPerGame ?? 21,
    winBy: settings.winBy ?? 2,
    cap: settings.cap ?? 30,
    gamesPerMatch: settings.gamesPerMatch ?? 3,
    roundOverrides: settings.roundOverrides ?? [],
    umpireSettings: {
      wrongAttemptLimit: settings.umpireSettings?.wrongAttemptLimit ?? 5,
      cooldownMinutes: settings.umpireSettings?.cooldownMinutes ?? 15,
      defaultTimerMinutes: settings.umpireSettings?.defaultTimerMinutes ?? 5,
    },
  };
};

// Badminton keeps the live rules imported above; pickleball tournaments swap in result-only rules.
const badmintonEngine = Object.freeze({
  undoableActions: ['point'], createInitialScoreState, awardPoint, acknowledgePrompt,
  undoPointState, validateNormalResult, buildMatchResult,
});

// Completed games only: an in-progress game is never counted as won.
function gamesWon(match, tournament) {
  const wins = { A: 0, B: 0 };
  const settings = tournamentSettings(tournament);
  for (const set of match.score?.sets ?? []) {
    const winner = sportOf(tournament) === 'pickleball'
      ? pickleballGameWinner(set, pickleballRulesFor(settings, match.round))
      : badmintonGameWinner(set, badmintonRulesFor(settings, match.round));
    if (winner) wins[winner] += 1;
  }
  return wins;
}
const scoringEngine = tournament => pickleballEngine(tournament) ?? badmintonEngine;

function parseSnapshot(raw) {
  try { return JSON.parse(raw); } catch { return null; }
}

// Score mutations that only exist for live scoring; pickleball rejects them (withdrawals and defaults stay).
const LIVE_ACTIONS = new Set(['coin_toss', 'point', 'undo', 'change_ends', 'retired', 'completed']);

// A pickleball match left "live" by the retired live scoring reads as upcoming until its result is entered.
const displayStatus = (tournament, status) => !hasLiveScoring(tournament) && status === 'live' ? 'scheduled' : status;

/** Status filter for match lists, with the same pickleball fallback as displayStatus. */
const statusFilter = (tournament, status) => {
  if (hasLiveScoring(tournament)) return status;
  if (status === 'live') return { $in: [] };
  return status === 'scheduled' ? { $in: ['scheduled', 'live'] } : status;
};

/** The format a result is validated against, so result forms can check scores before saving. */
const resultRules = rules => ({
  pointsPerGame: rules.pointsPerGame, winBy: rules.winBy, cap: rules.cap, gamesPerMatch: rules.gamesPerMatch,
});

function auditRow(actorId, targetId, targetType, action, before, after, reason = '') {
  return {
    actorId, targetId, targetType, action, reason: reason || action,
    before: snapshots(before), after: snapshots(after), createdAt: new Date(),
  };
}

function badmintonServe(scoreState, names) {
  if (!scoreState?.serverSide) return null;
  const serverId = scoreState.serverPlayerId ? String(scoreState.serverPlayerId) : null;
  return { side: scoreState.serverSide, server: serverId ? names.get(serverId)?.name ?? null : null };
}

/** Score event plus its audit row, inside the caller's transaction. */
export async function addScoreEvent(models, session, { match, sequence, actorId, assignmentId, action, side, reversesSequence, before, after }) {
  await models.score_events.create([{
    matchId: match._id, sequence, actorId, umpireAssignmentId: assignmentId ?? null,
    action, ...(side ? { side } : {}), ...(reversesSequence != null ? { reversesSequence } : {}),
    before: snapshots(before), after: snapshots(after), createdAt: new Date(),
  }], { session });
  await models.admin_audit.create([auditRow(
    actorId, match._id, 'match', `score_${action}`, before, after,
  )], { session });
}

async function notifyUsers(models, userIds, message, related, session, title = 'Umpire update', actionUrl = '/organizer/matches?tab=umpires') {
  const unique = [...new Set(userIds.map(String))];
  if (!unique.length) return;
  await models.notifications.create(unique.map(userId => ({
    userId, type: 'match', channel: 'in_app', title, message,
    related, actionUrl,
  })), { session, ordered: true });
}

function hasCurrentCourtCode(assignment, at) {
  return OPEN_ASSIGNMENT_STATUSES.includes(assignment.status)
    && Boolean(assignment.tournamentCourtId && assignment.day && assignment.codeExpiresAt > at);
}

async function currentCourtCodes(models, assignments, at, session = null) {
  const pending = assignments.filter(row => hasCurrentCourtCode(row, at));
  const codes = new Map();
  if (!pending.length) return codes;
  const byId = new Map(pending.map(row => [String(row._id), row]));
  const notices = await models.notifications.find({
    userId: { $in: pending.map(row => row.playerId) },
    'related.umpireAssignmentId': { $in: pending.map(row => row._id) },
    title: { $in: ['Umpire invitation', 'Umpire match assigned', 'Umpire code regenerated', 'Umpire assignment updated'] },
  }).select('userId related.umpireAssignmentId message').sort({ createdAt: -1 }).session(session).lean();
  for (const notice of notices) {
    const id = String(notice.related.umpireAssignmentId);
    const row = byId.get(id);
    if (!row || codes.has(id) || !sameId(row.playerId, notice.userId)) continue;
    // Verify against the current hash because an older notification may contain a replaced code.
    const code = notice.message.match(/\bis (\d{6})\. Open your Umpire area (?:to enter it|to accept the invitation and enter it|and unlock with your name and code)\.$/)?.[1];
    if (code && hashCode(row.codeSalt, code) === row.codeHash) codes.set(id, code);
  }
  return codes;
}

function serializeAssignment(assignment, court) {
  return {
    id: assignment._id, tournamentId: assignment.tournamentId,
    tournamentCourtId: assignment.tournamentCourtId, court: court?.name ?? 'Unassigned',
    day: assignment.day, playerId: assignment.playerId, status: assignment.status,
    codeExpiresAt: assignment.codeExpiresAt, wrongAttempts: assignment.wrongAttempts,
    lockedUntil: assignment.lockedUntil, unlockedAt: assignment.unlockedAt,
    eligibilityConfirmedBy: assignment.eligibilityConfirmedBy,
  };
}

async function getPlayerEntries(models, tournamentId, playerId, session) {
  const query = models.tournament_registrations.find({
    tournamentId, playerIds: playerId, status: { $in: ACTIVE_ENTRIES },
  }).select('_id categoryId playerIds teamName').lean();
  if (session) query.session(session);
  return query;
}

async function getPlayerNames(models, entries, session) {
  const playerIds = [...new Set(entries.flatMap(entry => entry.playerIds ?? []).map(String))];
  const query = models.users.find({ _id: { $in: playerIds } }).select('_id profile.firstName profile.lastName profile.middleInitial profile.suffix profile.team').lean();
  if (session) query.session(session);
  const users = await query;
  const names = new Map(users.map(user => [String(user._id), {
    id: user._id,
    rosterName: rosterName(user.profile),
    name: playerName(user.profile) || 'Player',
    team: user.profile?.team || 'None',
  }]));
  return names;
}

async function getEligibility(models, tournament, court, playerId, day, session) {
  const [entries, profile, tournamentMatches, allEntries] = await Promise.all([
    getPlayerEntries(models, tournament._id, playerId, session),
    models.users.findById(playerId).select('roles profile.firstName profile.lastName profile.middleInitial profile.suffix profile.team').session(session ?? null).lean(),
    models.matches.find({ tournamentId: tournament._id, scheduledAt: { $type: 'date' } })
      .select('entryA entryB registrationIds round matchNumber status scheduledAt scheduledEndAt courtId').session(session ?? null).lean(),
    models.tournament_registrations.find({
      playerIds: playerId, status: { $in: ACTIVE_ENTRIES },
    }).select('_id tournamentId playerIds teamName').session(session ?? null).lean(),
  ]);
  if (!profile || !profile.roles?.includes('player')) fail(404, 'NOT_FOUND', 'Registered player not found');
  const entryIds = new Set(entries.map(entry => String(entry._id)));
  const remaining = tournamentMatches.filter(match =>
    (match.registrationIds ?? []).some(entryId => entryIds.has(String(entryId)))
    && ['scheduled', 'live'].includes(match.status));
  const playedMatches = tournamentMatches.filter(match =>
    (match.registrationIds ?? []).some(entryId => entryIds.has(String(entryId)))
    && match.scheduledAt);
  const lastMatchDay = playedMatches.length
    ? playedMatches.map(match => manilaDayKey(match.scheduledAt)).sort().at(-1)
    : null;
  const allEntryIds = new Set(allEntries.map(entry => String(entry._id)));
  const outEntries = entries.length ? await entriesOut(models, entries, session) : new Set();
  const eliminated = entries.length > 0 && entries.every(entry => outEntries.has(String(entry._id)));
  const playerMatches = await models.matches.find({
    registrationIds: { $in: [...allEntryIds] }, status: { $in: ['scheduled', 'live'] },
    scheduledAt: { $type: 'date' },
  }).select('tournamentId registrationIds status scheduledAt scheduledEndAt round matchNumber').session(session ?? null).lean();
  const [dayStart, dayEnd] = dateRange(day);
  const courtId = court.courtListingId ?? court._id;
  const courtMatches = tournamentMatches.filter(match =>
    sameId(match.courtId, courtId) && match.scheduledAt >= dayStart && match.scheduledAt < dayEnd
    && ['scheduled', 'live'].includes(match.status));
  const hardConflicts = playerMatches.filter(playerMatch => {
    if (playerMatch.status === 'live') return true;
    const matchEnd = playerMatch.scheduledEndAt ?? new Date(+playerMatch.scheduledAt + 60 * 60000);
    return courtMatches.some(courtMatch => {
      const courtEnd = courtMatch.scheduledEndAt ?? new Date(+courtMatch.scheduledAt + 60 * 60000);
      return intervalsOverlap(
        { startAt: playerMatch.scheduledAt, endAt: matchEnd },
        { startAt: courtMatch.scheduledAt, endAt: courtEnd },
      );
    });
  });
  const courtEntryIds = new Set(courtMatches.flatMap(match => match.registrationIds ?? []).map(String));
  const playerTeam = normalizedName(profile.profile?.team);
  const entryRecords = courtEntryIds.size
    ? await models.tournament_registrations.find({ _id: { $in: [...courtEntryIds] } }).select('teamName').session(session ?? null).lean()
    : [];
  const teamWarning = Boolean(playerTeam && entryRecords.some(entry => normalizedName(entry.teamName) === playerTeam));
  const remainingDetails = remaining.map(match => ({
    round: match.round, matchNumber: match.matchNumber, status: match.status,
    scheduledAt: match.scheduledAt,
  }));
  const eligibleByMatches = !hardConflicts.length && !remaining.length && (!lastMatchDay || day > lastMatchDay);
  return {
    eligible: eligibleByMatches,
    hasEntries: entries.length > 0,
    eliminated,
    requiresEliminationConfirmation: entries.length > 0 && !eliminated,
    remainingMatches: remainingDetails,
    lastMatchDay,
    hardConflicts: hardConflicts.map(match => ({
      round: match.round, matchNumber: match.matchNumber, status: match.status, scheduledAt: match.scheduledAt,
    })),
    warnings: teamWarning ? ['The umpire’s team has an entry scheduled on this court.'] : [],
  };
}

function expiryForDay(day, tournament) {
  let expiresAt = nextManilaMidnight(manilaDateTime(day, '00:00'));
  if (tournament.endsAt && tournament.endsAt < expiresAt) expiresAt = tournament.endsAt;
  return expiresAt;
}

function nameMatches(user, value) {
  const expected = normalizedName(playerName(user.profile));
  return expected && normalizedName(value) === expected;
}

function matchesForCourt(match, court) {
  return sameId(match.courtId, court._id) || Boolean(court.courtListingId && sameId(match.courtId, court.courtListingId));
}

async function matchAttendance(models, match, playerIds, session) {
  const absentIds = [...new Set(playerIds.map(String))];
  if (!absentIds.length) return { defaultAbsentSide: null, defaultAbsentPlayerIds: [] };
  const entries = await models.tournament_registrations.find({
    _id: { $in: [match.entryA, match.entryB].filter(Boolean) },
  }).select('playerIds').session(session).lean();
  const byId = new Map(entries.map(entry => [String(entry._id), entry.playerIds.map(String)]));
  const playersA = byId.get(String(match.entryA)) ?? [];
  const playersB = byId.get(String(match.entryB)) ?? [];
  if (absentIds.some(id => !playersA.includes(id) && !playersB.includes(id))) {
    fail(422, 'VALIDATION_ERROR', 'An absent player is not in this match');
  }
  const absentA = playersA.some(id => absentIds.includes(id));
  const absentB = playersB.some(id => absentIds.includes(id));
  return { defaultAbsentSide: absentA && absentB ? 'both' : absentA ? 'A' : 'B', defaultAbsentPlayerIds: absentIds };
}

function matchUmpireId(match) {
  // Older matches already worked by an umpire may only have an active claim.
  const hasClaim = ['live', 'completed', 'walkover'].includes(match.status) || Boolean(match.defaultDueAt);
  return match.designatedUmpireAssignmentId ?? (hasClaim ? match.activeUmpireAssignmentId : null);
}

async function assertUmpireAvailable(models, assignment, match, session, queueCourt = null) {
  const otherIds = await models.umpire_assignments.distinct('_id', {
    playerId: assignment.playerId, status: { $in: OPEN_ASSIGNMENT_STATUSES }, _id: { $ne: assignment._id },
  }).session(session);
  const conflict = await models.matches.exists({
    _id: { $ne: match._id },
    activeUmpireAssignmentId: { $in: [assignment._id, ...otherIds] },
    $or: [{ status: 'live' }, { status: 'scheduled', defaultDueAt: { $type: 'date' } }],
    ...(queueCourt ? { $and: [{ $or: [
      { tournamentId: { $ne: match.tournamentId } },
      { courtId: { $nin: [queueCourt._id, queueCourt.courtListingId].filter(Boolean) } },
    ] }] } : {}),
  }).session(session);
  if (conflict) fail(409, 'UMPIRE_BUSY', queueCourt
    ? 'This umpire is working on another court. You can assign them to the next match on their current court.'
    : 'This umpire must finish their current match before working another match');
  if (otherIds.length) {
    // Serialize concurrent claims through any other active assignments for the same player.
    await models.umpire_assignments.updateMany(
      { _id: { $in: otherIds } }, { $inc: { scoreRevision: 1 } }, { session },
    );
  }
}

function buildSideSummaries(entries, names) {
  return entries.map(entry => ({
    entryId: entry?._id ?? null,
    names: (entry?.playerIds ?? []).map(playerId => names.get(String(playerId))?.name).filter(Boolean),
    rosterNames: (entry?.playerIds ?? []).map(id => names.get(String(id))?.rosterName).filter(Boolean),
    players: (entry?.playerIds ?? []).map(playerId => names.get(String(playerId))).filter(Boolean),
    team: entry?.teamName || 'None',
  }));
}
const publicSide = side => ({ names: side.names, rosterNames: side.rosterNames ?? side.names, team: side.team });

async function inviteToPool({ models, connection, user, tournament, playerId }) {
  let assignment;
  await connection.transaction(async session => {
    const existing = await models.umpire_assignments.findOne({
      tournamentId: tournament._id, playerId, tournamentCourtId: { $exists: false },
    }).session(session).lean();
    if (existing && OPEN_ASSIGNMENT_STATUSES.includes(existing.status)) {
      fail(409, 'CONFLICT', 'This player is already invited as an umpire');
    }
    const values = {
      tournamentId: tournament._id, playerId, invitedBy: user._id, status: 'invited',
      wrongAttempts: 0, lockedUntil: null, unlockedAt: null, acceptedAt: null,
      codeGeneration: (existing?.codeGeneration ?? 0), scoreRevision: (existing?.scoreRevision ?? 0),
    };
    if (existing) {
      const updated = await models.umpire_assignments.findOneAndUpdate(
        { _id: existing._id, status: existing.status },
        { $set: values, $unset: { tournamentCourtId: '', day: '', courtListingId: '', codeHash: '', codeSalt: '', codeExpiresAt: '', codeDeliveredAt: '' } },
        { new: true, runValidators: true, session },
      );
      if (!updated) fail(409, 'CONFLICT', 'Umpire invitation changed; reload');
      assignment = updated;
    } else {
      [assignment] = await models.umpire_assignments.create([values], { session });
    }
    await notifyUsers(models, [playerId], `${tournament.name}: you are invited to umpire. Accept in your Umpire area. The organizer assigns you to a match next.`, {
      tournamentId: tournament._id, umpireAssignmentId: assignment._id,
    }, session, 'Umpire invitation', '/player/umpire');
    await models.admin_audit.create([
      auditRow(user._id, assignment._id, 'umpire_assignment', 'umpire_invited', existing, { playerId }),
    ], { session, ordered: true });
  });
  return {
    assignment: serializeAssignment(assignment.toObject?.() ?? assignment, { name: 'Unassigned' }),
    code: null, warnings: [],
  };
}

async function emailUmpireCode(models, config, playerId, details) {
  if (!config) return;
  try {
    const player = await models.users.findById(playerId).select('email').lean();
    if (!player?.email) return;
    await deliverTournamentEmail(models, config, { to: player.email, ...buildUmpireCodeEmail(details), privateContent: true });
  } catch (error) {
    console.warn('[mail] umpire code email could not be sent', error.message);
  }
}

async function provisionUmpireForMatch({ models, connection, config, now, user, tournament, row, assigned, court, day, eligibility }) {
  const result = await connection.transaction(async session => {
    const at = now();
    const codeExpiresAt = expiryForDay(day, tournament);
    if (codeExpiresAt <= at) fail(409, 'UMPIRE_CODE_EXPIRED', 'Court day is past tournament end');
    const current = await models.umpire_assignments.findOne({
      _id: row._id, playerId: row.playerId, status: row.status, tournamentCourtId: row.tournamentCourtId ?? { $exists: false },
      day: row.day ?? { $exists: false },
    }).session(session).lean();
    if (!current) fail(409, 'CONFLICT', 'Umpire assignment changed; reload');
    if (assigned.defaultDueAt && !sameId(matchUmpireId(assigned), row._id)) {
      fail(409, 'CONFLICT', 'Resolve the default timer before changing the umpire');
    }
    const queueCourt = assigned.status === 'scheduled' && !assigned.defaultDueAt ? court : null;
    await assertUmpireAvailable(models, current, assigned, session, queueCourt);

    const moveCourt = eligibility && (!sameId(current.tournamentCourtId, court._id) || current.day !== day);
    const existingCode = moveCourt ? null : (await currentCourtCodes(models, [current], at, session)).get(String(row._id));
    const code = existingCode ?? newCode();
    const values = { codeDeliveredAt: at };
    if (!existingCode) {
      const codeSalt = randomBytes(16).toString('hex');
      Object.assign(values, {
        codeHash: hashCode(codeSalt, code), codeSalt, codeExpiresAt,
        wrongAttempts: 0, lockedUntil: null, codeGeneration: (current.codeGeneration ?? 0) + 1,
      });
    }
    if (eligibility) {
      Object.assign(values, {
        tournamentCourtId: court._id, courtListingId: court.courtListingId ?? null, day,
        ...(moveCourt ? { unlockedAt: null } : {}),
        eligibilityConfirmedBy: eligibility?.requiresEliminationConfirmation ? user._id : null,
        eligibilityConfirmedAt: eligibility?.requiresEliminationConfirmation ? at : null,
      });
    }
    const updated = await models.umpire_assignments.findOneAndUpdate(
      { _id: row._id }, { $set: values, $inc: { scoreRevision: 1 } },
      { new: true, runValidators: true, session },
    ).lean();
    const match = await models.matches.findOneAndUpdate(
      {
        _id: assigned._id, status: assigned.status, defaultDueAt: assigned.defaultDueAt ?? null,
        designatedUmpireAssignmentId: assigned.designatedUmpireAssignmentId ?? null,
      },
      { $set: {
        designatedUmpireAssignmentId: row._id,
        activeUmpireAssignmentId: assigned.status === 'live' || assigned.defaultDueAt ? row._id : null,
        liveUpdatedAt: at,
      } },
      { new: true, runValidators: true, session },
    ).lean();
    if (!match) fail(409, 'CONFLICT', 'Match changed; reload before assigning its umpire');

    await notifyUsers(models, [row.playerId], `${tournament.name}: you umpire ${match.round} ${match.matchNumber} on ${court.name} (${day}). Your code is ${code}. Open your Umpire area to enter it.`, {
      tournamentId: tournament._id, umpireAssignmentId: row._id, matchId: match._id,
    }, session, 'Umpire match assigned', '/player/umpire');
    await models.admin_audit.create([
      auditRow(user._id, match._id, 'match', 'umpire_match_assigned',
        { designatedUmpireAssignmentId: assigned.designatedUmpireAssignmentId ?? null },
        { designatedUmpireAssignmentId: row._id }, 'Organizer assigned the match umpire'),
      ...(eligibility ? [
        auditRow(user._id, row._id, 'umpire_assignment', 'umpire_assigned', { status: row.status }, {
          tournamentCourtId: court._id, day, codeExpiresAt, matchId: match._id,
          eligibilityConfirmedBy: values.eligibilityConfirmedBy,
        }),
      ] : []),
      ...(!existingCode ? [
        auditRow(user._id, row._id, 'umpire_assignment', 'umpire_code_generated', null, {
          codeGeneration: updated.codeGeneration, codeExpiresAt,
        }),
      ] : []),
    ], { session, ordered: true });
    return { assignment: serializeAssignment(updated, court), match, code };
  });
  await emailUmpireCode(models, config, row.playerId, {
    tournamentName: tournament.name, courtName: court.name, day, code: result.code,
    expiresAt: result.assignment.codeExpiresAt, match: result.match, invitation: result.assignment.status === 'invited',
  });
  return result;
}

export function createUmpiresService(models, connection, { now = () => new Date(), config } = {}) {
  async function getAssignmentForUser(user, assignmentId, { requireUnlocked = false, session } = {}) {
    const query = models.umpire_assignments.findOne({
      _id: assignmentId, playerId: user._id, status: 'active',
    });
    if (session) query.session(session);
    const assignment = await query.lean();
    if (!assignment) fail(403, 'FORBIDDEN', 'This court has no active umpire assignment for your account');
    if (!assignment.tournamentCourtId || !assignment.day) {
      fail(409, 'UMPIRE_NOT_ASSIGNED', 'This umpire is not assigned to a court yet');
    }
    const tournament = await models.tournaments.findById(assignment.tournamentId).session(session ?? null).lean();
    const current = now();
    const ended = ['cancelled', 'postponed', 'completed'].includes(tournament?.status)
      || (tournament?.endsAt && tournament.endsAt <= current);
    if (ended || assignment.codeExpiresAt <= current || manilaDayKey(current) !== assignment.day) {
      fail(410, 'UMPIRE_CODE_EXPIRED', 'Umpire code expired for this Manila court day');
    }
    if (assignment.lockedUntil && assignment.lockedUntil > current) {
      fail(423, 'UMPIRE_CODE_LOCKED', 'Umpire code is locked during its cool-down', { retryAt: assignment.lockedUntil });
    }
    if (requireUnlocked && !assignment.unlockedAt) fail(403, 'FORBIDDEN', 'Unlock this court with its code first');
    const court = await models.tournament_courts.findOne({
      _id: assignment.tournamentCourtId, tournamentId: assignment.tournamentId,
    }).session(session ?? null).lean();
    if (!court) fail(404, 'NOT_FOUND', 'Tournament court not found');
    return { assignment, tournament, court };
  }

  async function assertNoPlayerMatchOverlap(user, match, session) {
    const entries = await models.tournament_registrations.find({
      playerIds: user._id, status: { $in: ACTIVE_ENTRIES },
    }).select('_id').session(session).lean();
    const ids = entries.map(entry => entry._id);
    if (!ids.length) return;
    const live = await models.matches.exists({
      registrationIds: { $in: ids }, status: 'live',
    }).session(session);
    if (live) fail(409, 'PLAYER_MATCH_IN_PROGRESS', 'You cannot officiate while one of your matches is in progress');
    const startAt = match.scheduledAt;
    const endAt = match.scheduledEndAt ?? new Date(+startAt + 60 * 60000);
    const overlap = await models.matches.exists({
      registrationIds: { $in: ids }, status: 'scheduled',
      scheduledAt: { $lt: endAt }, scheduledEndAt: { $gt: startAt },
    }).session(session);
    if (overlap) fail(409, 'PLAYER_MATCH_OVERLAP', 'You have another match scheduled at this time');
  }

  async function currentAssignmentForMatch(user, matchId, assignmentId, session) {
    const { assignment, tournament, court } = await getAssignmentForUser(user, assignmentId, { requireUnlocked: true, session });
    const match = await models.matches.findOne({ _id: matchId, tournamentId: tournament._id })
      .session(session ?? null).lean();
    if (!match || !match.scheduledAt || manilaDayKey(match.scheduledAt) !== assignment.day) {
      fail(404, 'NOT_FOUND', 'Match is not assigned to you for this Manila day');
    }
    if (!sameId(matchUmpireId(match), assignment._id)) fail(403, 'FORBIDDEN', 'The organizer must assign you to this match');
    const category = await models.tournament_categories.findById(match.categoryId).session(session ?? null).lean();
    tournament.scoringSettings = { ...tournament.scoringSettings, ...stageRules(category, tournament, match), roundOverrides: [] };
    await assertNoPlayerMatchOverlap(user, match, session);
    return { assignment, tournament, court, match, settings: tournamentSettings(tournament) };
  }

  async function loadDashboard(user, assignmentId) {
    const { assignment, tournament, court } = await getAssignmentForUser(user, assignmentId, { requireUnlocked: true });
    const [dayStart, dayEnd] = dateRange(assignment.day);
    const candidates = await models.matches.find({
      tournamentId: tournament._id, status: { $in: ['scheduled', 'live', 'completed'] },
      scheduledAt: { $gte: dayStart, $lt: dayEnd },
      $or: [{ designatedUmpireAssignmentId: assignment._id }, { activeUmpireAssignmentId: assignment._id }],
    }).sort({ scheduledAt: 1 }).lean();
    const matches = candidates.filter(match => sameId(matchUmpireId(match), assignment._id));
    const priority = match => match.status === 'live' ? 0 : match.status === 'scheduled' ? 1 : 2;
    matches.sort((a, b) => priority(a) - priority(b));
    const [entries, courts] = await Promise.all([
      models.tournament_registrations.find({
        _id: { $in: matches.flatMap(match => [match.entryA, match.entryB]).filter(Boolean) },
      }).select('_id playerIds teamName').lean(),
      models.tournament_courts.find({ tournamentId: tournament._id }).select('name courtListingId').lean(),
    ]);
    const names = await getPlayerNames(models, entries);
    const entryMap = new Map(entries.map(entry => [String(entry._id), entry]));
    const categories = await models.tournament_categories.find({ _id: { $in: matches.map(match => match.categoryId) } })
      .select('type gender ageGroup levelLabel stageFormats legacyRoundFormats').lean();
    const categoryNames = new Map(categories.map(category => [String(category._id), categoryLabel(category)]));
    const categoryById = new Map(categories.map(category => [String(category._id), category]));
    const sport = sportOf(tournament);
    return {
      assignment: serializeAssignment(assignment, court),
      tournament: tournament.name,
      sport,
      defaultTimerMinutes: tournamentSettings(tournament).umpireSettings.defaultTimerMinutes,
      matches: matches.map(match => {
        const scoringRules = stageRules(categoryById.get(String(match.categoryId)), tournament, match);
        return {
          id: match._id, round: match.round, matchNumber: match.matchNumber,
          scheduledAt: match.scheduledAt, status: displayStatus(tournament, match.status), court: courts.find(item => matchesForCourt(match, item))?.name ?? court.name,
          category: categoryNames.get(String(match.categoryId)), group: match.groupKey,
          gamesPerMatch: scoringRules.gamesPerMatch,
          scoringRules,
          rules: resultRules(scoringRules),
          scores: match.score?.sets ?? [], outcomeType: match.outcomeType ?? null,
          winnerSide: match.winnerRegistrationId
            ? [match.entryA, match.entryB].findIndex(entryId => sameId(entryId, match.winnerRegistrationId)) : null,
          // Umpires are players: no registration IDs. Player account ids are needed for the coin toss.
          sides: [match.entryA, match.entryB].map((entryId, index) => {
            const entry = entryMap.get(String(entryId));
            if (!entry) return { names: [index === 0 ? match.labelA ?? 'TBD' : match.labelB ?? 'TBD'], players: [], team: 'None' };
            const { names: sideNames, rosterNames, players, team } = buildSideSummaries([entry], names)[0];
            return { names: sideNames, rosterNames, players: players.map(player => ({ id: player.id, name: player.name })), team };
          }),
          score: match.score ?? { sets: [] },
          scoreState: (sport === 'badminton' ? normalizeDoublesCourts(match.scoreState) : match.scoreState) ?? null,
          scoreSequence: match.scoreSequence ?? 0,
          defaultDueAt: match.defaultDueAt ?? null,
          defaultAbsentSide: match.defaultAbsentSide ?? null,
          defaultAbsentPlayerIds: (match.defaultAbsentPlayerIds ?? []).map(String),
          defaultOverrideBy: match.defaultOverrideBy ? String(match.defaultOverrideBy) : null,
          active: ['scheduled', 'live'].includes(match.status),
        };
      }),
    };
  }

  async function runScoreMutation(user, matchId, assignmentId, expectedSequence, action, transform, options = {}) {
    let recalculation = null;
    const result = await connection.transaction(async session => {
      const { assignment, tournament, match } = await currentAssignmentForMatch(user, matchId, assignmentId, session);
      if (LIVE_ACTIONS.has(action)) assertLiveScoring(tournament);
      if (tournament.resultsLockedAt) fail(409, 'RESULTS_LOCKED', 'Tournament results are locked');
      if ((!options.allowScheduled && match.status !== 'live')
        || (match.status === 'live' && (!match.activeUmpireAssignmentId || !sameId(match.activeUmpireAssignmentId, assignment._id)))) {
        fail(409, 'CONFLICT', 'Only the active umpire may score this live match');
      }
      const revision = assignment.scoreRevision ?? 0;
      const assignmentUpdate = await models.umpire_assignments.updateOne(
        { _id: assignment._id, playerId: user._id, status: 'active', scoreRevision: revision },
        { $inc: { scoreRevision: 1 } }, { session },
      );
      if (!assignmentUpdate.modifiedCount) fail(409, 'CONFLICT', 'Umpire assignment changed; reload and retry');
      if ((match.scoreSequence ?? 0) !== expectedSequence) fail(409, 'OUT_OF_ORDER', 'Score changed on the server. Reload the score and retry.');
      const before = match.scoreState;
      const nextState = await transform({ before, match, tournament, assignment, session });
      const eventAction = nextState.eventAction ?? action;
      const nextSequence = expectedSequence + 1;
      const sets = nextState.scoreState?.games?.map(game => ({ a: game.a, b: game.b })) ?? match.score?.sets ?? [];
      const updated = await models.matches.findOneAndUpdate(
        {
          _id: match._id,
          status: options.allowScheduled ? { $in: ['scheduled', 'live'] } : 'live',
          ...sequenceFilter(expectedSequence),
          ...(match.activeUmpireAssignmentId ? { activeUmpireAssignmentId: assignment._id } : {}),
        },
        {
          $set: {
            scoreSequence: nextSequence, scoreState: nextState.scoreState ?? match.scoreState,
            ...(nextState.score ? { score: nextState.score } : { score: { ...(match.score ?? {}), sets } }),
            ...(nextState.result ?? {}),
            ...(nextState.result?.status === 'completed' ? { completedAt: now() } : {}),
            activeUmpireAssignmentId: assignment._id,
            liveUpdatedAt: now(),
          },
        },
        { new: true, runValidators: true, session },
      );
      if (!updated) fail(409, 'OUT_OF_ORDER', 'Score changed on the server. Reload the score and retry.');
      await addScoreEvent(models, session, {
        match: updated, sequence: nextSequence, actorId: user._id, assignmentId: assignment._id,
        action: eventAction, side: options.side, reversesSequence: options.reversesSequence,
        before: { scoreState: before ?? null, score: match.score ?? null, status: match.status },
        after: { scoreState: updated.scoreState ?? null, score: updated.score ?? null, status: updated.status },
      });
      if (updated.status === 'completed' && match.status !== 'completed' && updated.categoryId) {
        recalculation = await recalculateCategory(models, session, updated.categoryId, {
          mode: 'skip', actorId: user._id, at: now(),
        });
      }
      return updated;
    });
    if (recalculation) await afterRecalculation(models, recalculation);
    return result;
  }

  return {
    eligible: async (user, tournamentId, playerId, courtId, day) => {
      await tournamentAccess(models, user, tournamentId);
      const court = await models.tournament_courts.findOne({ _id: courtId, tournamentId, status: 'active' }).lean();
      if (!court) fail(404, 'NOT_FOUND', 'Active tournament court not found');
      const tournament = await models.tournaments.findById(tournamentId).lean();
      if (!tournament || ['cancelled', 'postponed', 'completed'].includes(tournament.status)) {
        fail(409, 'CONFLICT', 'Tournament is no longer accepting umpire assignments');
      }
      const player = await models.users.findOne({ _id: playerId, status: 'active', roles: 'player', managed: { $ne: true } }).lean();
      if (!player) fail(404, 'NOT_FOUND', 'Registered player not found');
      return getEligibility(models, tournament, court, playerId, day);
    },

    listPlayers: async (user, tournamentId, query) => {
      await tournamentAccess(models, user, tournamentId);
      const regex = new RegExp(query.q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      const filter = {
        status: 'active', roles: 'player', managed: { $ne: true },
        $or: [{ 'profile.firstName': regex }, { 'profile.lastName': regex }, { 'profile.suffix': regex }, { 'profile.team': regex }],
      };
      const users = await models.users.find({
        ...filter,
      }).select('_id profile.firstName profile.lastName profile.middleInitial profile.suffix profile.team').sort({ 'profile.lastName': 1, 'profile.firstName': 1 })
        .skip((query.page - 1) * query.limit).limit(query.limit).lean();
      const total = await models.users.countDocuments(filter);
      return {
        data: users.map(player => ({
          id: player._id, name: playerName(player.profile),
          team: player.profile?.team || 'None',
        })),
        meta: { page: query.page, limit: query.limit, total },
      };
    },

    listManager: async (user, tournamentId, query) => {
      await tournamentAccess(models, user, tournamentId);
      const filter = { tournamentId };
      if (query.day) filter.day = query.day;
      if (query.courtId) filter.tournamentCourtId = query.courtId;
      if (query.status) filter.status = query.status;
      // Closed assignments of deleted accounts drop out; an open one stays so it can still be revoked.
      const gone = await deletedUserIds(models, await models.umpire_assignments.distinct('playerId', { tournamentId }));
      if (gone.length) filter.$nor = [{ playerId: { $in: gone }, status: { $in: ['revoked', 'declined', 'expired'] } }];
      const [rows, total] = await Promise.all([
        models.umpire_assignments.find(filter).sort({ day: 1, tournamentCourtId: 1 })
          .skip((query.page - 1) * query.limit).limit(query.limit).lean(),
        models.umpire_assignments.countDocuments(filter),
      ]);
      const at = now();
      const [courts, players, codes] = await Promise.all([
        models.tournament_courts.find({ _id: { $in: rows.map(row => row.tournamentCourtId) } }).select('name').lean(),
        models.users.find({ _id: { $in: rows.map(row => row.playerId) } }).select('profile.firstName profile.lastName profile.middleInitial profile.suffix').lean(),
        currentCourtCodes(models, rows.filter(row => !row.unlockedAt), at),
      ]);
      const courtNames = new Map(courts.map(court => [String(court._id), court.name]));
      const playerNames = new Map(players.map(player => [String(player._id), playerName(player.profile)]));
      return {
        data: rows.map(row => ({
          ...serializeAssignment(row, { name: courtNames.get(String(row.tournamentCourtId)) }),
          playerName: playerNames.get(String(row.playerId)) ?? 'Deleted player',
          code: codes.get(String(row._id)) ?? null,
          canSendCode: hasCurrentCourtCode(row, at) && !row.unlockedAt && !codes.has(String(row._id)),
        })),
        meta: { page: query.page, limit: query.limit, total },
      };
    },

    invite: async (user, tournamentId, { tournamentCourtId, playerId, day, confirmEliminated }) => {
      const tournament = await tournamentAccess(models, user, tournamentId);
      if (['cancelled', 'postponed', 'completed'].includes(tournament.status)) {
        fail(409, 'CONFLICT', 'Tournament is no longer accepting umpire assignments');
      }
      const player = await models.users.findOne({ _id: playerId, status: 'active', roles: 'player', managed: { $ne: true } }).select('profile.firstName profile.lastName profile.middleInitial profile.suffix profile.team').lean();
      if (!player) fail(404, 'NOT_FOUND', 'Registered player not found');
      if ((!tournamentCourtId && day) || (tournamentCourtId && !day)) {
        fail(422, 'VALIDATION_ERROR', 'Choose both a court and a day, or neither for a pool invite');
      }
      if (!tournamentCourtId) return inviteToPool({ models, connection, user, tournament, playerId });
      const court = await models.tournament_courts.findOne({ _id: tournamentCourtId, tournamentId, status: 'active' }).lean();
      if (!court) fail(404, 'NOT_FOUND', 'Active tournament court not found');
      if (!court.windows.some(window => manilaDayKey(window.startAt) === day)) fail(422, 'VALIDATION_ERROR', 'Court is not available on this Manila day');
      const eligibility = await getEligibility(models, tournament, court, playerId, day);
      if (eligibility.hardConflicts.length) fail(409, 'UMPIRE_INELIGIBLE', 'Player has a match in progress or an overlapping match', eligibility);
      if (eligibility.remainingMatches.length) fail(409, 'UMPIRE_INELIGIBLE', 'Player still has unplayed matches', eligibility);
      if (eligibility.lastMatchDay && day <= eligibility.lastMatchDay) fail(409, 'UMPIRE_INELIGIBLE', 'Players with entries may officiate from the day after their last match', eligibility);
      if (eligibility.requiresEliminationConfirmation && !confirmEliminated) {
        fail(409, 'ELIMINATION_CONFIRMATION_REQUIRED', 'Confirm the player is eliminated before assigning them', eligibility);
      }
      const code = newCode();
      const codeSalt = randomBytes(16).toString('hex');
      const codeExpiresAt = expiryForDay(day, tournament);
      if (codeExpiresAt <= now()) fail(409, 'UMPIRE_CODE_EXPIRED', 'Court day is past tournament end');
      let assignment;
      await connection.transaction(async session => {
        const existing = await models.umpire_assignments.findOne({
          tournamentCourtId, day,
        }).session(session).lean();
        if (existing && !['revoked', 'declined', 'expired'].includes(existing.status)) {
          fail(409, 'CONFLICT', 'This court already has an umpire assigned for that day');
        }
        const values = {
          tournamentId, tournamentCourtId, courtListingId: court.courtListingId ?? null, day,
          playerId, invitedBy: user._id, status: 'invited',
          codeHash: hashCode(codeSalt, code), codeSalt, codeExpiresAt, wrongAttempts: 0,
          lockedUntil: null, unlockedAt: null, acceptedAt: null, codeDeliveredAt: null,
          codeGeneration: (existing?.codeGeneration ?? 0) + 1,
          scoreRevision: (existing?.scoreRevision ?? 0) + 1,
          eligibilityConfirmedBy: eligibility.requiresEliminationConfirmation ? user._id : null,
          eligibilityConfirmedAt: eligibility.requiresEliminationConfirmation ? now() : null,
        };
        if (existing) {
          const updated = await models.umpire_assignments.findOneAndUpdate(
            { _id: existing._id, status: existing.status },
            { $set: values }, { new: true, runValidators: true, session },
          );
          if (!updated) fail(409, 'CONFLICT', 'Court umpire assignment changed; reload');
          assignment = updated;
        } else {
          [assignment] = await models.umpire_assignments.create([values], { session });
        }
        await notifyUsers(models, [playerId], `${tournament.name}: you are invited to umpire ${court.name} on ${day}. Your one-time code is ${code}. Open your Umpire area to accept the invitation and enter it.`, {
          tournamentId, umpireAssignmentId: assignment._id,
        }, session, 'Umpire invitation', '/player/umpire');
        await models.admin_audit.create([
          auditRow(user._id, assignment._id, 'umpire_assignment', 'umpire_invited', existing, {
            playerId, day, tournamentCourtId, eligibilityConfirmedBy: values.eligibilityConfirmedBy,
          }),
          auditRow(user._id, assignment._id, 'umpire_assignment', 'umpire_code_generated', null, {
            codeGeneration: values.codeGeneration, codeExpiresAt,
          }),
          ...(values.eligibilityConfirmedBy ? [auditRow(user._id, assignment._id, 'umpire_assignment', 'umpire_elimination_confirmed', null, {
            playerId, day, confirmedBy: user._id,
          })] : []),
        ], { session, ordered: true });
      });
      await emailUmpireCode(models, config, playerId, {
        tournamentName: tournament.name, courtName: court.name, day, code, expiresAt: codeExpiresAt, invitation: true,
      });
      return {
        assignment: serializeAssignment(assignment.toObject?.() ?? assignment, court),
        code,
        warnings: eligibility.warnings,
      };
    },

    assignMatch: async (user, tournamentId, assignmentId, { matchId, confirmEliminated = false }) => {
      const tournament = await tournamentAccess(models, user, tournamentId);
      if (['cancelled', 'postponed', 'completed'].includes(tournament.status)) {
        fail(409, 'CONFLICT', 'Tournament is no longer accepting umpire assignments');
      }
      const row = await models.umpire_assignments.findOne({ _id: assignmentId, tournamentId }).lean();
      if (!row) fail(404, 'NOT_FOUND', 'Umpire assignment not found');
      if (row.status !== 'active') fail(409, 'CONFLICT', 'The umpire must accept the invitation first');
      const assigned = await models.matches.findOne({ _id: matchId, tournamentId }).lean();
      if (!assigned) fail(404, 'NOT_FOUND', 'Match not found');
      if (!['scheduled', 'live'].includes(assigned.status)) fail(409, 'CONFLICT', 'Only a scheduled or live match can take an umpire');
      if (!assigned.courtId || !assigned.scheduledAt) fail(422, 'VALIDATION_ERROR', 'The match needs a court and a time first');
      const court = await models.tournament_courts.findOne({ tournamentId,
        $or: [{ _id: assigned.courtId }, { courtListingId: assigned.courtId }], status: 'active' }).lean();
      if (!court) fail(404, 'NOT_FOUND', 'Active tournament court not found');
      const day = manilaDayKey(assigned.scheduledAt);
      const eligibility = await getEligibility(models, tournament, court, row.playerId, day);
      if (eligibility.hardConflicts.length) fail(409, 'UMPIRE_INELIGIBLE', 'Player has a match in progress or an overlapping match', eligibility);
      if (eligibility.remainingMatches.length) fail(409, 'UMPIRE_INELIGIBLE', 'Player still has unplayed matches', eligibility);
      if (eligibility.lastMatchDay && day <= eligibility.lastMatchDay) fail(409, 'UMPIRE_INELIGIBLE', 'Players with entries may officiate from the day after their last match', eligibility);
      if (eligibility.requiresEliminationConfirmation && !confirmEliminated) {
        fail(409, 'ELIMINATION_CONFIRMATION_REQUIRED', 'Confirm the player is eliminated before assigning them', eligibility);
      }
      const result = await provisionUmpireForMatch({ models, connection, config, now, user, tournament, row, assigned, court, day, eligibility });
      return { assignment: result.assignment, code: result.code, warnings: eligibility.warnings };
    },

    regenerate: async (user, tournamentId, assignmentId, { playerId, confirmEliminated = false } = {}) => {
      const tournament = await tournamentAccess(models, user, tournamentId);
      if (['cancelled', 'postponed', 'completed'].includes(tournament.status)) {
        fail(409, 'CONFLICT', 'Tournament is no longer accepting umpire assignments');
      }
      const previous = await models.umpire_assignments.findOne({ _id: assignmentId, tournamentId }).lean();
      if (!previous) fail(404, 'NOT_FOUND', 'Umpire assignment not found');
      if (!previous.tournamentCourtId || !previous.day) fail(409, 'CONFLICT', 'Assign a court before generating a code');
      if (previous.day < manilaDayKey(now())) fail(409, 'CONFLICT', 'Past-day umpire codes cannot be regenerated');
      const court = await models.tournament_courts.findById(previous.tournamentCourtId).lean();
      if (!court) fail(404, 'NOT_FOUND', 'Tournament court not found');
      const nextPlayerId = playerId ?? previous.playerId;
      const player = await models.users.findOne({ _id: nextPlayerId, status: 'active', roles: 'player', managed: { $ne: true } })
        .select('profile.firstName profile.lastName profile.middleInitial profile.suffix profile.team').lean();
      if (!player) fail(404, 'NOT_FOUND', 'Registered player not found');
      const samePlayer = sameId(nextPlayerId, previous.playerId);
      const eligibility = await getEligibility(models, tournament, court, nextPlayerId, previous.day);
      if (eligibility.hardConflicts.length || eligibility.remainingMatches.length
        || (eligibility.lastMatchDay && previous.day <= eligibility.lastMatchDay)) {
        fail(409, 'UMPIRE_INELIGIBLE', 'Player is not eligible for this court day', eligibility);
      }
      if (eligibility.requiresEliminationConfirmation && !samePlayer && !confirmEliminated) {
        fail(409, 'ELIMINATION_CONFIRMATION_REQUIRED', 'Confirm the player is eliminated before reassigning them', eligibility);
      }
      const code = newCode();
      const salt = randomBytes(16).toString('hex');
      const codeExpiresAt = expiryForDay(previous.day, tournament);
      if (codeExpiresAt <= now()) fail(409, 'UMPIRE_CODE_EXPIRED', 'Court day is past tournament end');
      let updated;
      await connection.transaction(async session => {
        updated = await models.umpire_assignments.findOneAndUpdate(
          { _id: previous._id, status: { $in: OPEN_ASSIGNMENT_STATUSES } },
          { $set: {
            playerId: nextPlayerId, invitedBy: user._id,
            status: samePlayer && previous.status === 'active' ? 'active' : 'invited',
            codeHash: hashCode(salt, code), codeSalt: salt, codeExpiresAt,
            wrongAttempts: 0, lockedUntil: null, unlockedAt: null, codeDeliveredAt: null,
            acceptedAt: samePlayer ? previous.acceptedAt ?? now() : null,
            eligibilityConfirmedBy: eligibility.requiresEliminationConfirmation
              ? confirmEliminated ? user._id : previous.eligibilityConfirmedBy
              : null,
            eligibilityConfirmedAt: eligibility.requiresEliminationConfirmation
              ? confirmEliminated ? now() : previous.eligibilityConfirmedAt
              : null,
            codeGeneration: (previous.codeGeneration ?? 0) + 1,
          }, $inc: { scoreRevision: 1 } },
          { new: true, runValidators: true, session },
        );
        if (!updated) fail(409, 'CONFLICT', 'Umpire assignment is no longer active');
        await notifyUsers(models, [nextPlayerId], `${tournament.name}: your one-time code for ${court.name} on ${previous.day} is ${code}. Open your Umpire area to enter it.`, {
          tournamentId, umpireAssignmentId: previous._id,
        }, session, samePlayer ? 'Umpire code regenerated' : 'Umpire assignment updated', '/player/umpire');
        await models.admin_audit.create([
          auditRow(user._id, previous._id, 'umpire_assignment', samePlayer ? 'umpire_code_regenerated' : 'umpire_reassigned', previous, {
            playerId: nextPlayerId, codeGeneration: updated.codeGeneration, codeExpiresAt,
          }),
        ], { session });
      });
      await emailUmpireCode(models, config, nextPlayerId, {
        tournamentName: tournament.name, courtName: court.name, day: previous.day, code,
        expiresAt: codeExpiresAt, invitation: updated.status === 'invited',
      });
      return { assignment: serializeAssignment(updated.toObject(), court), code, warnings: eligibility.warnings };
    },

    revoke: async (user, tournamentId, assignmentId) => {
      await tournamentAccess(models, user, tournamentId);
      const assignment = await models.umpire_assignments.findOneAndUpdate(
        { _id: assignmentId, tournamentId, status: { $in: OPEN_ASSIGNMENT_STATUSES } },
        { $set: { status: 'revoked', unlockedAt: null, lockedUntil: null },
          $unset: { tournamentCourtId: '', courtListingId: '', day: '', codeHash: '', codeSalt: '', codeExpiresAt: '', codeDeliveredAt: '' },
          $inc: { scoreRevision: 1 } },
        { new: true },
      );
      if (!assignment) fail(409, 'CONFLICT', 'No active umpire assignment to revoke');
      recordAudit(models, user._id, assignment._id, 'umpire_assignment', 'umpire_code_revoked', null, {
        tournamentId, day: assignment.day, playerId: assignment.playerId,
      });
      return { id: assignment._id, status: assignment.status };
    },

    removeAssignment: async (user, tournamentId, assignmentId) => {
      await tournamentAccess(models, user, tournamentId);
      const row = await models.umpire_assignments.findOne({ _id: assignmentId, tournamentId }).lean();
      if (!row) fail(404, 'NOT_FOUND', 'Umpire assignment not found');
      const terminal = ['revoked', 'declined', 'expired'].includes(row.status);
      if (!terminal && row.tournamentCourtId) fail(409, 'CONFLICT', 'Revoke the assignment before removing it');
      const liveClaim = await models.matches.countDocuments({ activeUmpireAssignmentId: row._id, status: 'live' });
      if (liveClaim) fail(409, 'CONFLICT', 'This umpire has a live match and cannot be removed');
      const eventRefs = await models.score_events.countDocuments({ umpireAssignmentId: row._id });
      if (eventRefs) fail(409, 'CONFLICT', 'This umpire has scores on record and cannot be removed');
      const cleared = await models.matches.updateMany(
        { designatedUmpireAssignmentId: row._id, status: { $ne: 'live' } },
        { $set: { designatedUmpireAssignmentId: null } },
      );
      const removed = await models.umpire_assignments.deleteOne({ _id: row._id });
      if (!removed.deletedCount) fail(409, 'CONFLICT', 'Umpire assignment changed; reload');
      recordAudit(models, user._id, row._id, 'umpire_assignment', 'umpire_assignment_removed',
        { status: row.status, playerId: row.playerId, undesignatedMatches: cleared.modifiedCount ?? 0 }, null);
      return { id: row._id };
    },


    listMine: async user => {
      const day = manilaDayKey(now());
      const rows = await models.umpire_assignments.find({
        playerId: user._id, status: { $in: ['invited', 'accepted', 'active'] },
        $or: [{ day: { $gte: day } }, { day: { $exists: false } }],
      }).sort({ day: 1 }).lean();
      const courts = await models.tournament_courts.find({ _id: { $in: rows.map(row => row.tournamentCourtId) } }).select('name').lean();
      const tournaments = await models.tournaments.find({ _id: { $in: rows.map(row => row.tournamentId) } }).select('name').lean();
      const courtNames = new Map(courts.map(court => [String(court._id), court.name]));
      const tournamentNames = new Map(tournaments.map(tournament => [String(tournament._id), tournament.name]));
      return rows.map(row => ({
        ...serializeAssignment(row, { name: courtNames.get(String(row.tournamentCourtId)) }),
        tournamentName: tournamentNames.get(String(row.tournamentId)) ?? 'Tournament',
      }));
    },

    accept: async (user, assignmentId) => {
      const updated = await models.umpire_assignments.findOneAndUpdate(
        { _id: assignmentId, playerId: user._id, status: 'invited',
          $or: [{ codeExpiresAt: { $gt: now() } }, { codeExpiresAt: { $exists: false } }] },
        { $set: { status: 'active', acceptedAt: now() } }, { new: true },
      );
      if (!updated) fail(409, 'CONFLICT', 'Invitation is expired or no longer available');
      recordAudit(models, user._id, updated._id, 'umpire_assignment', 'umpire_invite_accepted', { status: 'invited' }, { status: 'active' });
      return { id: updated._id, status: updated.status };
    },

    decline: async (user, assignmentId) => {
      const updated = await models.umpire_assignments.findOneAndUpdate(
        { _id: assignmentId, playerId: user._id, status: 'invited' },
        { $set: { status: 'declined' } }, { new: true },
      );
      if (!updated) fail(409, 'CONFLICT', 'Invitation is no longer available');
      recordAudit(models, user._id, updated._id, 'umpire_assignment', 'umpire_invite_declined', { status: 'invited' }, { status: 'declined' });
      return { id: updated._id, status: updated.status };
    },

    unlock: async (user, { assignmentId, name, code }) => {
      const assignment = await models.umpire_assignments.findOne({
        _id: assignmentId, playerId: user._id, status: 'active',
      }).lean();
      if (!assignment) fail(404, 'NOT_FOUND', 'Umpire invitation not found');
      if (!assignment.tournamentCourtId || !assignment.day) {
        fail(409, 'UMPIRE_NOT_ASSIGNED', 'This umpire is not assigned to a court yet');
      }
      const tournament = await models.tournaments.findById(assignment.tournamentId).lean();
      const current = now();
      const ended = !tournament || ['cancelled', 'postponed', 'completed'].includes(tournament.status)
        || (tournament.endsAt && tournament.endsAt <= current);
      if (ended || assignment.codeExpiresAt <= current || assignment.day !== manilaDayKey(current)) {
        await expireAssignment(models, assignment, user._id);
        fail(410, 'UMPIRE_CODE_EXPIRED', 'Umpire code expired for this Manila court day');
      }
      if (assignment.lockedUntil && assignment.lockedUntil > current) {
        fail(423, 'UMPIRE_CODE_LOCKED', 'Umpire code is locked during its cool-down', { retryAt: assignment.lockedUntil });
      }
      const account = name?.trim()
        ? await models.users.findById(user._id).select('profile.firstName profile.lastName profile.middleInitial profile.suffix').lean()
        : null;
      const validCode = /^\d{6}$/.test(code) && timingSafeEqual(
        Buffer.from(hashCode(assignment.codeSalt, code), 'hex'),
        Buffer.from(assignment.codeHash, 'hex'),
      );
      if ((account && !nameMatches(account, name)) || !validCode) {
        const settings = tournamentSettings(tournament).umpireSettings;
        await recordWrongAttempt(models, connection, assignment, user._id, settings, current);
        fail(401, 'INVALID_UMPIRE_CODE', account ? 'Name or court code is incorrect' : 'Court code is incorrect');
      }
      const updated = await connection.transaction(async session => {
        const openMatch = await models.matches.exists({
          tournamentId: assignment.tournamentId,
          $or: [
            { designatedUmpireAssignmentId: assignment._id, status: { $in: ['scheduled', 'live'] } },
            { designatedUmpireAssignmentId: null, activeUmpireAssignmentId: assignment._id, status: 'live' },
            { designatedUmpireAssignmentId: null, activeUmpireAssignmentId: assignment._id, status: 'scheduled', defaultDueAt: { $type: 'date' } },
          ],
        }).session(session);
        if (assignment.unlockedAt && !openMatch) fail(401, 'INVALID_UMPIRE_CODE', 'Court code is incorrect');
        // Court-only credentials are single-use. The assigned match allows this account to re-enter.
        const values = { unlockedAt: current, wrongAttempts: 0, lockedUntil: null };
        if (!openMatch) {
          values.codeSalt = randomBytes(16).toString('hex');
          values.codeHash = hashCode(values.codeSalt, newCode());
        }
        const result = await models.umpire_assignments.findOneAndUpdate(
          {
            _id: assignment._id, playerId: user._id, status: 'active',
            codeHash: assignment.codeHash, codeExpiresAt: { $gt: current },
            $or: [{ lockedUntil: null }, { lockedUntil: { $lte: current } }],
          },
          { $set: values },
          { new: true, session },
        );
        if (!result) fail(409, 'CONFLICT', 'Code changed or expired; reload your umpire assignments');
        await models.admin_audit.create([auditRow(user._id, assignment._id, 'umpire_assignment', 'umpire_code_unlocked', null, {
          playerId: user._id, unlockedAt: current,
        })], { session });
        return result;
      });
      recordAudit(models, user._id, updated._id, 'umpire_assignment', 'umpire_code_delivery_acknowledged', null, { unlockedAt: current });
      return loadDashboard(user, updated._id);
    },

    dashboard: loadDashboard,

    startMatch: async (user, assignmentId, matchId, expectedSequence) => {
      const result = await connection.transaction(async session => {
        const { assignment, tournament, match } = await currentAssignmentForMatch(user, matchId, assignmentId, session);
        assertLiveScoring(tournament);
        if (tournament.resultsLockedAt) fail(409, 'RESULTS_LOCKED', 'Tournament results are locked');
        if (!match.entryA || !match.entryB) fail(409, 'CONFLICT', 'Both match entries must be resolved before starting');
        await models.tournament_categories.updateOne({_id:match.categoryId},{ $inc:{resultsRevision:1} },{session});
        const earliestStart = new Date(+match.scheduledAt - EARLY_START_MINUTES * 60000);
        if (now() < earliestStart) fail(409, 'MATCH_START_TOO_EARLY', `Match can start at ${earliestStart.toISOString()}`);
        if (match.defaultDueAt) fail(409, 'CONFLICT', 'Default timer is already running');
        if (!['scheduled', 'live'].includes(match.status)) fail(409, 'CONFLICT', 'Match cannot be started in its current status');
        if ((match.scoreSequence ?? 0) !== expectedSequence) fail(409, 'OUT_OF_ORDER', 'Match changed. Reload before starting.');
        await assertUmpireAvailable(models, assignment, match, session);
        const revision = assignment.scoreRevision ?? 0;
        const assignmentUpdate = await models.umpire_assignments.updateOne(
          { _id: assignment._id, status: 'active', playerId: user._id, scoreRevision: revision },
          { $inc: { scoreRevision: 1 } }, { session },
        );
        if (!assignmentUpdate.modifiedCount) fail(409, 'CONFLICT', 'Umpire assignment changed; reload');
        const previousLive = await models.matches.exists({
          _id: { $ne: match._id }, courtId: match.courtId,
          status: 'live', scheduledAt: { $lt: match.scheduledAt },
        }).session(session);
        const before = { status: match.status, scoreSequence: match.scoreSequence ?? 0, activeUmpireAssignmentId: match.activeUmpireAssignmentId ?? null };
        const sequence = expectedSequence + 1;
        const updated = await models.matches.findOneAndUpdate(
          { _id: match._id, status: match.status, ...sequenceFilter(expectedSequence) },
          { $set: {
            status: 'live', activeUmpireAssignmentId: assignment._id,
            scoreSequence: sequence, liveUpdatedAt: now(),
          } }, { new: true, runValidators: true, session },
        );
        if (!updated) fail(409, 'OUT_OF_ORDER', 'Match changed. Reload before starting.');
        await addScoreEvent(models, session, {
          match: updated, sequence, actorId: user._id, assignmentId: assignment._id,
          action: match.status === 'live' ? 'resume' : 'start',
          before, after: { status: 'live', scoreSequence: sequence, activeUmpireAssignmentId: assignment._id },
        });
        return { match: updated, warning: previousLive ? 'Previous match on this court is still in progress.' : null };
      });
      return { match: result.match, warning: result.warning };
    },

    coinToss: async (user, matchId, assignmentId, expectedSequence, input) => runScoreMutation(
      user, matchId, assignmentId, expectedSequence, 'coin_toss',
      async ({ match, tournament }) => {
        if (match.scoreState) fail(409, 'CONFLICT', 'Coin toss is already recorded');
        const [entryA, entryB] = [match.entryA, match.entryB];
        if (!entryA || !entryB) fail(409, 'CONFLICT', 'Resolve both match entries before the coin toss');
        const [a, b] = await Promise.all([
          models.tournament_registrations.findById(entryA).select('playerIds').lean(),
          models.tournament_registrations.findById(entryB).select('playerIds').lean(),
        ]);
        const scoreState = scoringEngine(tournament).createInitialScoreState({
          playersA: a.playerIds, playersB: b.playerIds, ...input,
        });
        return { scoreState, score: { sets: scoreState.games, walkover: false, note: '' } };
      },
    ),

    point: async (user, matchId, assignmentId, expectedSequence, side) => runScoreMutation(
      user, matchId, assignmentId, expectedSequence, 'point',
      ({ before, match, tournament }) => {
        if (!before) fail(409, 'CONFLICT', 'Record the coin toss before scoring');
        const scoreState = scoringEngine(tournament).awardPoint(before, side, tournamentSettings(tournament), match.round);
        return { scoreState, score: { ...(match.score ?? {}), sets: scoreState.games, walkover: false } };
      }, { side },
    ),

    undo: async (user, matchId, assignmentId, expectedSequence) => runScoreMutation(
      user, matchId, assignmentId, expectedSequence, 'undo',
      async ({ before, match, tournament, session }) => {
        const undone = await models.score_events.distinct('reversesSequence', { matchId, action: 'undo' }).session(session);
        const point = await models.score_events.findOne({
          matchId, action: { $in: scoringEngine(tournament).undoableActions }, sequence: { $nin: undone },
        }).sort({ sequence: -1 }).session(session).lean();
        if (!point) fail(409, 'CONFLICT', 'No point is available to undo');
        const scoreState = scoringEngine(tournament).undoPointState(before, point);
        return { scoreState, score: { ...(match.score ?? {}), sets: scoreState.games, walkover: false }, reversesSequence: point.sequence };
      },
      {},
    ),

    resolvePrompt: async (user, matchId, assignmentId, expectedSequence) => runScoreMutation(
      user, matchId, assignmentId, expectedSequence, 'change_ends',
      ({ before, match, tournament }) => {
        if (!before) fail(409, 'CONFLICT', 'Score state is not initialized');
        const scoreState = scoringEngine(tournament).acknowledgePrompt(before);
        return {
          scoreState, score: { ...(match.score ?? {}), sets: scoreState.games },
          eventAction: before.prompt === 'interval' ? 'interval' : before.prompt === 'next_game' ? 'next_game' : 'change_ends',
        };
      },
    ),

    retire: async (user, matchId, assignmentId, expectedSequence, losingSide, reason = '') => runScoreMutation(
      user, matchId, assignmentId, expectedSequence, 'retired',
      ({ before, match, tournament }) => {
        if (!reason?.trim()) fail(422, 'VALIDATION_ERROR', 'Retirement needs a reason');
        if (!before) fail(409, 'CONFLICT', 'Start and coin toss must happen before retirement');
        const winnerSide = losingSide === 'A' ? 'B' : 'A';
        const result = scoringEngine(tournament).buildMatchResult({
          match, outcomeType: 'RETIRED', winnerSide, scoreState: before,
          settings: tournamentSettings(tournament), round: match.round, reason,
        });
        return { scoreState: { ...before, matchWinnerSide: winnerSide, prompt: null }, score: result.score, result: {
          status: 'completed', outcomeType: 'RETIRED', winnerRegistrationId: result.winnerRegistrationId,
          loserRegistrationId: result.loserRegistrationId, resultStats: result.resultStats,
        } };
      }, { side: losingSide },
    ),

    withdraw: async (user, matchId, assignmentId, expectedSequence, losingSide, reason = '') => runScoreMutation(
      user, matchId, assignmentId, expectedSequence, 'withdrawn',
      ({ before, match, tournament }) => {
        if (!['scheduled','live'].includes(match.status) || !match.entryA || !match.entryB) fail(409,'CONFLICT','Choose a pending or live match with both sides known');
        const winnerSide = losingSide === 'A' ? 'B' : 'A';
        const result = scoringEngine(tournament).buildMatchResult({ match, outcomeType:'WITHDRAWN', winnerSide, scoreState:before,
          settings:tournamentSettings(tournament), round:match.round, reason });
        return { scoreState:before ? {...before,matchWinnerSide:winnerSide,prompt:null} : null, score:result.score,
          result:{status:'completed',outcomeType:'WITHDRAWN',winnerRegistrationId:result.winnerRegistrationId,
            loserRegistrationId:result.loserRegistrationId,resultStats:result.resultStats,defaultDueAt:null,defaultAbsentSide:null} };
      }, { side:losingSide, allowScheduled:true },
    ),

    startDefaultTimer: async (user, matchId, assignmentId, expectedSequence, absentSide, absentPlayerId, absentPlayerIds) => runScoreMutation(
      user, matchId, assignmentId, expectedSequence, 'default_timer',
      async ({ match, tournament, assignment, session }) => {
        if (!['A', 'B', 'both'].includes(absentSide)) fail(422, 'VALIDATION_ERROR', 'Choose absent side A, B, or both');
        if (match.status !== 'scheduled' || match.defaultDueAt) fail(409, 'CONFLICT', 'Default timer cannot start for this match');
        if (now() < match.scheduledAt) fail(409, 'MATCH_NOT_DUE', 'Default timer starts at scheduled match time');
        await assertUmpireAvailable(models, assignment, match, session);
        const minutes = tournamentSettings(tournament).umpireSettings.defaultTimerMinutes ?? 5;
        let attendance = { defaultAbsentSide: absentSide, defaultAbsentPlayerIds: [] };
        if (absentPlayerIds) {
          if (absentPlayerId) fail(422, 'VALIDATION_ERROR', 'Use one format for absent players');
          attendance = await matchAttendance(models, match, absentPlayerIds, session);
          if (attendance.defaultAbsentSide !== absentSide) fail(422, 'VALIDATION_ERROR', 'Absent players must match the selected side');
        } else if (absentPlayerId) {
          const entryId = absentSide === 'A' ? match.entryA : absentSide === 'B' ? match.entryB : null;
          if (!entryId) fail(422, 'VALIDATION_ERROR', 'Choose a side with a known entry for the absent player');
          const entry = await models.tournament_registrations.findById(entryId).select('playerIds').session(session ?? null).lean();
          if (!entry?.playerIds.map(String).includes(String(absentPlayerId))) {
            fail(422, 'VALIDATION_ERROR', 'The absent player is not on that side');
          }
          attendance.defaultAbsentPlayerIds = [String(absentPlayerId)];
        }
        const defaultDueAt = new Date(+now() + minutes * 60000);
        return { scoreState: match.scoreState ?? null, score: match.score ?? { sets: [], walkover: false }, result: { defaultDueAt, ...attendance } };
      }, { side: ['A', 'B'].includes(absentSide) ? absentSide : undefined, allowScheduled: true },
    ),

    finalizeDefault: async (user, matchId, assignmentId, expectedSequence) => {
      const pre = await models.matches.findById(matchId).select('defaultAbsentSide tournamentId').lean();
      const result = await runScoreMutation(
        user, matchId, assignmentId, expectedSequence, 'walkover',
        ({ match, tournament }) => {
          if (!match.defaultDueAt || now() < match.defaultDueAt) {
            const minutes = tournamentSettings(tournament).umpireSettings.defaultTimerMinutes ?? 5;
            fail(409, 'DEFAULT_TIMER_RUNNING', `Wait for the ${minutes}-minute defaulting time`);
          }
          if (match.defaultAbsentSide === 'both') {
            return { scoreState: match.scoreState ?? null, score: match.score ?? { sets: [], walkover: false }, result: {
              defaultDueAt: null, defaultAbsentSide: null, defaultAbsentPlayerIds: [],
            }, eventAction: 'default_expired' };
          }
          const { outcomeType, result } = defaultExpiryResult(match, tournament);
          return { scoreState: null, score: result.score, result: {
            status: 'completed', outcomeType, winnerRegistrationId: result.winnerRegistrationId,
            loserRegistrationId: result.loserRegistrationId, resultStats: result.resultStats,
            defaultDueAt: null,
          }, eventAction: outcomeType === 'DOUBLE_DEFAULT' ? 'double_default' : 'walkover' };
        }, { allowScheduled: true },
      );
      if (pre?.defaultAbsentSide === 'both') {
        const tournament = await models.tournaments.findById(pre.tournamentId).select('organizerId').lean();
        if (tournament?.organizerId) {
          await notifyUsers(models, [tournament.organizerId],
            'Both sides missed the match. No result was recorded; please decide what happens next.',
            { tournamentId: pre.tournamentId, matchId }, null, 'Default expired with no result');
        }
      }
      return result;
    },

    arriveDefault: async (user, matchId, assignmentId, expectedSequence, absentPlayerIds) => runScoreMutation(
      user, matchId, assignmentId, expectedSequence, 'player_arrived',
      async ({ match, session }) => {
        if (!match.defaultDueAt) fail(409, 'CONFLICT', 'No default timer is running for this match');
        if (match.status !== 'scheduled') fail(409, 'CONFLICT', 'Only a scheduled match can resume after the timer');
        if (absentPlayerIds && now() >= match.defaultDueAt) fail(409, 'CONFLICT', 'The default timer has already ended');
        const attendance = await matchAttendance(models, match, absentPlayerIds ?? [], session);
        const defaultDueAt = attendance.defaultAbsentSide ? match.defaultDueAt : null;
        return {
          scoreState: match.scoreState ?? null, score: match.score ?? { sets: [], walkover: false },
          result: { defaultDueAt, ...attendance },
        };
      }, { allowScheduled: true },
    ),

    overrideDefault: async (user, tournamentId, matchId, { note } = {}) => {
      await tournamentAccess(models, user, tournamentId);
      const match = await models.matches.findOne({ _id: matchId, tournamentId }).lean();
      if (!match) fail(404, 'NOT_FOUND', 'Match not found');
      if (match.status !== 'scheduled' || !match.defaultDueAt) fail(409, 'CONFLICT', 'No default timer is running for this match');
      const absentEntryId = match.defaultAbsentSide === 'A' ? match.entryA : match.defaultAbsentSide === 'B' ? match.entryB : null;
      let partial = false;
      if (absentEntryId) {
        const entry = await models.tournament_registrations.findById(absentEntryId).select('playerIds').lean();
        const absentCount = (match.defaultAbsentPlayerIds ?? []).length;
        partial = (entry?.playerIds?.length ?? 0) > 1 && absentCount > 0 && absentCount < entry.playerIds.length;
      }
      if (!partial) fail(409, 'CONFLICT', 'Only a partially absent doubles side can play on with an organizer override');
      const result = await connection.transaction(async session => {
        const updated = await models.matches.findOneAndUpdate(
          { _id: match._id, status: 'scheduled', defaultDueAt: match.defaultDueAt },
          { $set: {
            defaultDueAt: null, defaultAbsentSide: null, defaultAbsentPlayerIds: [],
            defaultOverrideBy: user._id, defaultOverrideAt: now(),
          } },
          { new: true, runValidators: true, session },
        ).lean();
        if (!updated) fail(409, 'CONFLICT', 'The match changed; reload and try again');
        await models.admin_audit.create([{
          actorId: user._id, targetId: match._id, targetType: 'match', action: 'default_overridden',
          reason: note?.trim() || 'Organizer let a partially absent pair play on',
          before: JSON.stringify({ defaultDueAt: match.defaultDueAt, defaultAbsentSide: match.defaultAbsentSide ?? null }),
          after: JSON.stringify({ defaultDueAt: null, defaultAbsentSide: null }),
          createdAt: now(),
        }], { session });
        return updated;
      });
      emitLiveScore(match._id);
      return { id: result._id, status: result.status };
    },

    complete: async (user, matchId, assignmentId, expectedSequence) => runScoreMutation(
      user, matchId, assignmentId, expectedSequence, 'completed',
      ({ before, match, tournament }) => {
        if (!before?.matchWinnerSide) fail(409, 'CONFLICT', 'The scoring rules have not determined a match winner');
        const result = scoringEngine(tournament).buildMatchResult({
          match, outcomeType: 'NORMAL', winnerSide: before.matchWinnerSide,
          scoreState: before, settings: tournamentSettings(tournament), round: match.round,
        });
        return { scoreState: { ...before, prompt: null }, score: result.score, result: {
          status: 'completed', outcomeType: 'NORMAL', winnerRegistrationId: result.winnerRegistrationId,
          loserRegistrationId: result.loserRegistrationId, resultStats: result.resultStats,
        } };
      },
    ),

    liveMatches: async (user, tournamentId, query) => {
      const tournament = await models.tournaments.findOne({
        _id: tournamentId, schedulePublishedAt: { $type: 'date' }, status: { $in: ['open', 'closed', 'ongoing', 'completed'] },
      }).lean();
      if (!tournament) fail(404, 'NOT_FOUND', 'Published tournament live scores not found');
      const filter = { tournamentId, scheduledAt: { $type: 'date' }, status: { $in: ['scheduled', 'live', 'completed'] } };
      if (query.status) filter.status = statusFilter(tournament, query.status);
      const [matches, total] = await Promise.all([
        models.matches.find(filter).sort({ scheduledAt: 1 }).skip((query.page - 1) * query.limit).limit(query.limit).lean(),
        models.matches.countDocuments(filter),
      ]);
      const entries = await models.tournament_registrations.find({
        _id: { $in: matches.flatMap(match => [match.entryA, match.entryB]).filter(Boolean) },
      }).select('_id playerIds teamName').lean();
      const names = await getPlayerNames(models, entries);
      const entryMap = new Map(entries.map(entry => [String(entry._id), entry]));
      const absentees = match => {
        const specific = (match.defaultAbsentPlayerIds ?? [])
          .map(playerId => names.get(String(playerId))?.name).filter(Boolean);
        if (specific.length) return [specific];
        const ids = match.defaultAbsentSide === 'both' ? [match.entryA, match.entryB]
          : match.defaultAbsentSide === 'A' ? [match.entryA]
            : match.defaultAbsentSide === 'B' ? [match.entryB] : [];
        return ids.map(entryId => {
          const entry = entryMap.get(String(entryId));
          return entry ? buildSideSummaries([entry], names)[0].names : ['TBD'];
        });
      };
      const courts = await models.tournament_courts.find({ tournamentId }).select('_id courtListingId name').lean();
      const courtNames = new Map(courts.map(court => [String(court.courtListingId ?? court._id), court.name]));
      const liveCategories = await models.tournament_categories.find({ _id: { $in: matches.map(match => match.categoryId) } })
        .select('type gender ageGroup levelLabel stageFormats legacyRoundFormats').lean();
      const liveCategoryById = new Map(liveCategories.map(category => [String(category._id), category]));
      const liveCategoryNames = new Map(liveCategories.map(c => [String(c._id), [c.levelLabel, c.ageGroup,
        { mens: "Men's", womens: "Women's", mixed: 'Mixed' }[c.gender]].filter(Boolean).join(' ')]));
      return {
        data: matches.map(match => ({
          id: match._id, round: match.round, matchNumber: match.matchNumber,
          status: displayStatus(tournament, match.status), scheduledAt: match.scheduledAt,
          score: match.score?.sets ?? [], currentGame: hasLiveScoring(tournament) ? match.scoreState?.currentGame ?? null : null,
          gamesWon: gamesWon(match, tournament), outcomeType: match.outcomeType ?? null,
          defaultDueAt: match.defaultDueAt ?? null, defaultAbsentSide: match.defaultAbsentSide ?? null,
          absent: absentees(match),
          gamesPerMatch: stageRules(liveCategoryById.get(String(match.categoryId)), tournament, match).gamesPerMatch,
          category: liveCategoryNames.get(String(match.categoryId)) ?? 'Category',
          court: courtNames.get(String(match.courtId)) ?? 'Court',
          sides: [match.entryA, match.entryB].map((entryId, index) => {
            const entry = entryMap.get(String(entryId));
            return entry
              ? publicSide(buildSideSummaries([entry], names)[0])
              : { names: [index === 0 ? match.labelA ?? 'TBD' : match.labelB ?? 'TBD'], team: 'None' };
          }),
          sport: sportOf(tournament),
          serve: badmintonServe(match.scoreState, names),
          prompt: match.scoreState?.prompt ?? null,
        })),
        meta: { page: query.page, limit: query.limit, total },
      };
    },

    liveMatch: async (_user, matchId) => {
      const match = await models.matches.findById(matchId).lean();
      if (!match) fail(404, 'NOT_FOUND', 'Match not found');
      const tournament = await models.tournaments.findOne({
        _id: match.tournamentId, schedulePublishedAt: { $type: 'date' },
        status: { $in: ['open', 'closed', 'ongoing', 'completed'] },
      }).select('sport').lean();
      if (!tournament) fail(404, 'NOT_FOUND', 'Published match not found');
      const entries = await models.tournament_registrations.find({
        _id: { $in: [match.entryA, match.entryB].filter(Boolean) },
      }).select('_id playerIds teamName').lean();
      const names = await getPlayerNames(models, entries);
      const entryMap = new Map(entries.map(entry => [String(entry._id), entry]));
      const absentSpecific = (match.defaultAbsentPlayerIds ?? []).map(playerId => names.get(String(playerId))?.name).filter(Boolean);
      const absentEntryIds = match.defaultAbsentSide === 'both' ? [match.entryA, match.entryB]
        : match.defaultAbsentSide === 'A' ? [match.entryA]
          : match.defaultAbsentSide === 'B' ? [match.entryB] : [];
      const court = await models.tournament_courts.findOne({
        tournamentId: match.tournamentId,
        $or: [{ _id: match.courtId }, { courtListingId: match.courtId }],
      }).select('name').lean();
      const singleCategory = match.categoryId
        ? await models.tournament_categories.findById(match.categoryId).select('stageFormats legacyRoundFormats').lean()
        : null;
      const singleTournament = await models.tournaments.findById(match.tournamentId).select('scoringSettings').lean();
      const wins = gamesWon(match, { ...singleTournament, sport: sportOf(tournament) });
      return {
        round: match.round, matchNumber: match.matchNumber, status: displayStatus(tournament, match.status),
        scheduledAt: match.scheduledAt, court: court?.name ?? 'Court',
        gamesPerMatch: stageRules(singleCategory, singleTournament ?? {}, match).gamesPerMatch,
        score: match.score?.sets ?? [], currentGame: hasLiveScoring(tournament) ? match.scoreState?.currentGame ?? null : null,
        gamesWon: wins, outcomeType: match.outcomeType ?? null,
        defaultDueAt: match.defaultDueAt ?? null, defaultAbsentSide: match.defaultAbsentSide ?? null,
        absent: absentSpecific.length ? [absentSpecific] : absentEntryIds.map(entryId => {
          const entry = entryMap.get(String(entryId));
          return entry ? buildSideSummaries([entry], names)[0].names : ['TBD'];
        }),
        sides: [match.entryA, match.entryB].map((entryId, index) => {
          const entry = entryMap.get(String(entryId));
          return entry
            ? publicSide(buildSideSummaries([entry], names)[0])
            : { names: [index === 0 ? match.labelA ?? 'TBD' : match.labelB ?? 'TBD'], team: 'None' };
        }),
        sport: sportOf(tournament), serve: badmintonServe(match.scoreState, names),
        prompt: match.scoreState?.prompt ?? null,
      };
    },

    pointLog: async (_user, matchId) => {
      const match = await models.matches.findById(matchId).lean();
      if (!match) fail(404, 'NOT_FOUND', 'Match not found');
      const tournament = await models.tournaments.findOne({
        _id: match.tournamentId, schedulePublishedAt: { $type: 'date' },
        status: { $in: ['open', 'closed', 'ongoing', 'completed'] },
      }).select('_id').lean();
      if (!tournament) fail(404, 'NOT_FOUND', 'Published match not found');
      const events = await models.score_events.find({ matchId: match._id, action: 'point' })
        .sort({ sequence: 1 }).select('sequence side after createdAt').lean();
      const entries = await models.tournament_registrations.find({
        _id: { $in: [match.entryA, match.entryB].filter(Boolean) },
      }).select('_id playerIds teamName').lean();
      const names = await getPlayerNames(models, entries);
      const sideNames = [match.entryA, match.entryB].map(entryId => {
        const entry = entries.find(item => String(item._id) === String(entryId));
        return entry ? buildSideSummaries([entry], names)[0].names : [];
      });
      return {
        matchId: match._id,
        points: events.map(event => {
          const state = parseSnapshot(event.after)?.scoreState ?? null;
          const last = state?.games?.at(-1) ?? null;
          const serverId = state?.serverPlayerId ? String(state.serverPlayerId) : null;
          return {
            sequence: event.sequence,
            side: event.side ?? null,
            scorer: event.side === 'A' ? sideNames[0] : event.side === 'B' ? sideNames[1] : [],
            server: serverId ? names.get(serverId)?.name ?? 'Player' : null,
            game: state?.currentGame ?? null,
            score: last ? { a: last.a, b: last.b } : null,
            at: event.createdAt,
          };
        }),
      };
    },

    managerMatches: async (user, tournamentId, query) => {
      const tournament = await tournamentAccess(models, user, tournamentId);
      const filter = {
        tournamentId, scheduledAt: { $type: 'date' },
        status: query.status ? statusFilter(tournament, query.status) : { $in: ['scheduled', 'live', 'completed', 'walkover'] },
      };
      if (query.q) {
        const regex = new RegExp(query.q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
        const words = query.q.split(/[\s,]+/).filter(Boolean);
        const people = words.length ? await models.users.find({$and:words.map(word=>{
          const term = new RegExp(word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
          return {$or:[{'profile.firstName':term},{'profile.lastName':term},{'profile.suffix':term}]};
        })}).distinct('_id') : [];
        const entries = await models.tournament_registrations.find({tournamentId,$or:[{playerIds:{$in:people}},{teamName:regex}]}).distinct('_id');
        filter.$or = [{entryA:{$in:entries}},{entryB:{$in:entries}}];
      }
      const [matches, total] = await Promise.all([
        models.matches.find(filter).sort({ scheduledAt: 1 }).skip((query.page - 1) * query.limit).limit(query.limit).lean(),
        models.matches.countDocuments(filter),
      ]);
      const [assignments, courts, categories] = await Promise.all([
        models.umpire_assignments.find({
          tournamentId, _id: { $in: matches.map(matchUmpireId).filter(Boolean) },
        }).select('playerId status day tournamentCourtId unlockedAt codeExpiresAt codeSalt codeHash').lean(),
        models.tournament_courts.find({ tournamentId }).select('_id courtListingId name').lean(),
        models.tournament_categories.find({tournamentId}).select('type gender ageGroup levelLabel stageFormats legacyRoundFormats').lean(),
      ]);
      const at = now();
      const codes = await currentCourtCodes(models, assignments, at);
      const categoryById = new Map(categories.map(c => [String(c._id), c]));
      const categoryNames = new Map(categories.map(c => [String(c._id), categoryLabel(c)]));
      const userIds = [...new Set(assignments.map(item => String(item.playerId)))];
      const users = await models.users.find({ _id: { $in: userIds } }).select('profile.firstName profile.lastName profile.middleInitial profile.suffix').lean();
      const entries = await models.tournament_registrations.find({
        _id: { $in: matches.flatMap(match => [match.entryA, match.entryB]).filter(Boolean) },
      }).select('_id playerIds teamName').lean();
      const names = await getPlayerNames(models, entries);
      const assignmentById = new Map(assignments.map(item => [String(item._id), item]));
      const userNames = new Map(users.map(user => [String(user._id), playerName(user.profile)]));
      const courtsById = new Map(courts.map(court => [String(court.courtListingId ?? court._id), court.name]));
      const entryById = new Map(entries.map(entry => [String(entry._id), entry]));
      return {
        data: matches.map(match => {
          const open = ['scheduled', 'live'].includes(match.status);
          const assigned = assignmentById.get(String(matchUmpireId(match)));
          const umpireAssignment = open && !OPEN_ASSIGNMENT_STATUSES.includes(assigned?.status) ? null : assigned;
          const umpire = umpireAssignment ? userNames.get(String(umpireAssignment.playerId)) ?? 'Umpire' : null;
          const umpireCode = open ? codes.get(String(umpireAssignment?._id)) ?? null : null;
          const entered = match.resultEntry;
          // A pickleball result may have been checked against a format the organizer picked for this match.
          const rules = entered?.pointsPerGame
            ? { pointsPerGame: entered.pointsPerGame, gamesPerMatch: entered.gamesPerMatch, winBy: 2, cap: 99 }
            : stageRules(categoryById.get(String(match.categoryId)), tournament, match);
          return {
            id: match._id, round: match.round, matchNumber: match.matchNumber, status: displayStatus(tournament, match.status),
            scheduledAt: match.scheduledAt, court: courtsById.get(String(match.courtId)) ?? 'Court',
            category: categoryNames.get(String(match.categoryId)), group: match.groupKey, scores: match.score?.sets ?? [],
            gamesPerMatch: rules.gamesPerMatch, rules: resultRules(rules),
            resultEntry: entered
              ? { courtLabel: entered.courtLabel ?? '', refereeName: entered.refereeName ?? '', notes: entered.notes ?? '' }
              : null,
            winnerSide: match.winnerRegistrationId ? [match.entryA,match.entryB].findIndex(e=>sameId(e,match.winnerRegistrationId)) : null,
            score: match.score?.sets ?? [], scoreSequence: match.scoreSequence ?? 0,
            defaultDueAt: match.defaultDueAt ?? null, defaultAbsentSide: match.defaultAbsentSide ?? null,
            defaultAbsentPlayerIds: (match.defaultAbsentPlayerIds ?? []).map(String),
            defaultOverrideBy: match.defaultOverrideBy ? String(match.defaultOverrideBy) : null,
            absent: (() => {
              const specific = (match.defaultAbsentPlayerIds ?? []).map(playerId => userNames.get(String(playerId))).filter(Boolean);
              if (specific.length) return [specific];
              const entryId = match.defaultAbsentSide === 'A' ? match.entryA : match.defaultAbsentSide === 'B' ? match.entryB : null;
              const entry = entryId ? entryById.get(String(entryId)) : null;
              if (!entry) return match.defaultAbsentSide === 'both' ? [['TBD']] : [];
              return [entry.playerIds.map(playerId => userNames.get(String(playerId)) ?? 'Player')];
            })(),
            outcomeType: match.outcomeType ?? null,
            corrected: Boolean(match.corrected),
            umpire,
            designatedUmpireAssignmentId: match.designatedUmpireAssignmentId ? String(match.designatedUmpireAssignmentId) : null,
            designatedUmpire: match.designatedUmpireAssignmentId ? umpire : null,
            umpireCode,
            umpireCodeAssignmentId: open && !umpireCode && umpireAssignment?.status === 'active'
              && umpireAssignment.codeExpiresAt > at ? String(umpireAssignment._id) : null,
            umpireStatus: umpireAssignment?.status ?? null, umpireActiveNow: Boolean(umpireAssignment?.unlockedAt),
            sides: [match.entryA, match.entryB].map((entryId, index) => {
              const entry = entryById.get(String(entryId));
              return entry ? buildSideSummaries([entry], names)[0] : {
                entryId: null, names: [index === 0 ? match.labelA ?? 'TBD' : match.labelB ?? 'TBD'],
                team: 'None',
              };
            }),
          };
        }),
        meta: { page: query.page, limit: query.limit, total, sport: sportOf(tournament) },
      };
    },

    assignMatchUmpire: async (user, tournamentId, matchId, { assignmentId, confirmEliminated = false, resendCode = false }) => {
      const tournament = await tournamentAccess(models, user, tournamentId);
      if (['cancelled', 'postponed', 'completed'].includes(tournament.status)) {
        fail(409, 'CONFLICT', 'Tournament is no longer accepting umpire assignments');
      }
      const match = await models.matches.findOne({ _id: matchId, tournamentId }).lean();
      if (!match) fail(404, 'NOT_FOUND', 'Match not found');
      if (!['scheduled', 'live'].includes(match.status)) fail(409, 'CONFLICT', 'Only a scheduled or live match can take an umpire');
      if (resendCode && !assignmentId) fail(422, 'VALIDATION_ERROR', 'Select the assigned umpire to send their code');
      if (assignmentId) {
        const target = await models.umpire_assignments.findOne({ _id: assignmentId, tournamentId }).lean();
        if (!target || !OPEN_ASSIGNMENT_STATUSES.includes(target.status)) fail(404, 'NOT_FOUND', 'Active umpire assignment not found');
        if (!match.scheduledAt) fail(422, 'VALIDATION_ERROR', 'The match needs a time first');
        const day = manilaDayKey(match.scheduledAt);
        const court = await models.tournament_courts.findOne({ tournamentId,
          $or: [{ _id: match.courtId }, { courtListingId: match.courtId }], status: 'active' }).lean();
        if (!court) fail(404, 'NOT_FOUND', 'Active tournament court not found');
        if (target.day && target.day !== day) {
          fail(422, 'VALIDATION_ERROR', 'The umpire is assigned to a different Manila day');
        }
        if (resendCode && !sameId(matchUmpireId(match), target._id)) {
          fail(409, 'CONFLICT', 'Match umpire changed; reload before sending the code');
        }
        let eligibility;
        if (!target.tournamentCourtId || !target.day) {
          if (target.status !== 'active') fail(409, 'CONFLICT', 'The umpire must accept the invitation first');
          eligibility = await getEligibility(models, tournament, court, target.playerId, day);
          if (eligibility.hardConflicts.length) fail(409, 'UMPIRE_INELIGIBLE', 'Player has a match in progress or an overlapping match', eligibility);
          if (eligibility.remainingMatches.length) fail(409, 'UMPIRE_INELIGIBLE', 'Player still has unplayed matches', eligibility);
          if (eligibility.lastMatchDay && day <= eligibility.lastMatchDay) fail(409, 'UMPIRE_INELIGIBLE', 'Players with entries may officiate from the day after their last match', eligibility);
          if (eligibility.requiresEliminationConfirmation && !confirmEliminated) {
            fail(409, 'ELIMINATION_CONFIRMATION_REQUIRED', 'Confirm the player is eliminated before assigning them', eligibility);
          }
        }
        const result = await provisionUmpireForMatch({
          models, connection, config, now, user, tournament, row: target, assigned: match, court, day, eligibility,
        });
        return { id: result.match._id, status: result.match.status, designatedUmpireAssignmentId: target._id, code: result.code };
      }
      if (match.status !== 'scheduled' || match.defaultDueAt) fail(409, 'CONFLICT', 'Only a match that has not started can be unassigned');
      const updated = await models.matches.findOneAndUpdate(
        { _id: match._id, status: 'scheduled', defaultDueAt: null, designatedUmpireAssignmentId: match.designatedUmpireAssignmentId ?? null },
        { $set: { designatedUmpireAssignmentId: null, activeUmpireAssignmentId: null, liveUpdatedAt: now() } },
        { new: true, runValidators: true },
      ).lean();
      if (!updated) fail(409, 'CONFLICT', 'Match changed; reload before clearing its umpire');
      await models.admin_audit.create([auditRow(user._id, match._id, 'match', 'umpire_match_unassigned',
        { designatedUmpireAssignmentId: match.designatedUmpireAssignmentId ?? null },
        { designatedUmpireAssignmentId: null }, 'Organizer cleared the match umpire')], {});
      return { id: updated._id, status: updated.status, designatedUmpireAssignmentId: null, code: null };
    },

    umpireResult: async (user, matchId, input, { correction = false, asManager = false, tournamentId: scopedTournamentId } = {}) => {
      const match = await models.matches.findById(matchId).lean();
      if (!match) fail(404, 'NOT_FOUND', 'Match not found');
      const verifyAssignment = async session => {
        if (asManager) {
          if (scopedTournamentId && String(match.tournamentId) !== String(scopedTournamentId)) fail(404, 'NOT_FOUND', 'Match not found');
          await tournamentAccess(models, user, match.tournamentId);
          const managed = await models.tournaments.findById(match.tournamentId).session(session ?? null).lean();
          return { assignment: null, tournament: managed };
        }
        const context = await currentAssignmentForMatch(user, matchId, input.assignmentId, session);
        if (context.match.activeUmpireAssignmentId && !sameId(context.match.activeUmpireAssignmentId, input.assignmentId)) {
          fail(403, 'FORBIDDEN', 'Another umpire owns this match');
        }
        return context;
      };
      await verifyAssignment(null);
      if (!match.entryA || !match.entryB) fail(409, 'CONFLICT', 'Both entries must be known before recording a result');
      if (correction && match.status !== 'completed') fail(409, 'CONFLICT', 'Only completed matches can be corrected');
      if (!correction && match.status === 'completed') fail(409, 'CONFLICT', 'Use result correction for a completed match');
      if (input.outcomeType === 'DISQUALIFIED' && !input.reason?.trim()) {
        fail(422, 'VALIDATION_ERROR', 'Disqualification needs a reason');
      }
      if (asManager && !input.reason?.trim()) fail(422, 'VALIDATION_ERROR', 'Correction needs a reason');
      if (correction && !asManager) await correctionWindowOk(models, match, now());
      const tournament = await models.tournaments.findById(match.tournamentId).lean();
      if (tournament.resultsLockedAt) fail(409, 'RESULTS_LOCKED', 'Tournament results are locked');
      const category = await models.tournament_categories.findById(match.categoryId).lean();
      tournament.scoringSettings = { ...tournament.scoringSettings, ...stageRules(category, tournament, match), roundOverrides: [] };
      let winnerSide = input.winnerSide ?? null;
      // Pickleball keeps its result in score.sets only, which also drops any state left by the retired live scoring.
      const live = hasLiveScoring(tournament);
      let scoreState = live ? match.scoreState ?? null : null;
      let scoreGames = input.games ?? match.score?.sets ?? [];
      if (input.outcomeType === 'NORMAL') {
        const result = scoringEngine(tournament).validateNormalResult(scoreGames, tournamentSettings(tournament), match.round);
        winnerSide = result.winnerSide;
        if (live) {
          scoreState = {
            ...(scoreState ?? {}), games: scoreGames, gamesWonA: result.wins.A, gamesWonB: result.wins.B,
            currentGame: scoreGames.length, matchWinnerSide: winnerSide, prompt: null,
          };
        }
      } else if (input.outcomeType === 'DOUBLE_DEFAULT') {
        winnerSide = null;
      } else if (!['A', 'B'].includes(winnerSide)) {
        fail(422, 'VALIDATION_ERROR', 'Choose the winner side for this outcome');
      }
      const result = scoringEngine(tournament).buildMatchResult({
        match, outcomeType: input.outcomeType, winnerSide,
        scoreState: scoreState ? { ...scoreState, games: scoreGames } : { games: scoreGames },
        settings: tournamentSettings(tournament), round: match.round, reason: input.reason ?? '',
      });
      const after = {
        status: 'completed', outcomeType: input.outcomeType,
        score: result.score, winnerRegistrationId: result.winnerRegistrationId,
        loserRegistrationId: result.loserRegistrationId, resultStats: result.resultStats,
        ...(correction ? {} : { completedAt: now() }),
      };
      const expectedSequence = input.expectedSequence;
      const eventAction = correction ? 'correction' : input.outcomeType === 'NORMAL' ? 'completed' : input.outcomeType.toLowerCase();
      const disqualifiedEntryId = input.outcomeType === 'DISQUALIFIED'
        ? idString(match[winnerSide === 'A' ? 'entryB' : 'entryA'])
        : null;
      if (disqualifiedEntryId) {
        const unplayed = await models.matches.find({
          categoryId: match.categoryId, registrationIds: disqualifiedEntryId,
          status: 'scheduled', _id: { $ne: match._id },
        }).select('_id round matchNumber').lean();
        if (unplayed.length && !input.confirm) {
          fail(409, 'CONFIRMATION_REQUIRED', 'Played results stand. Confirm that remaining matches become walkovers for the opponents.', {
            matches: unplayed.map(item => ({ matchId: item._id, round: item.round, matchNumber: item.matchNumber })),
          });
        }
      }
      let recalculation = null;
      const updated = await connection.transaction(async session => {
        const { assignment, tournament: current } = await verifyAssignment(session);
        if (!current || current.resultsLockedAt) fail(409, 'RESULTS_LOCKED', 'Tournament results are locked');
        if (assignment) await models.umpire_assignments.updateOne({_id:assignment._id},{ $inc:{scoreRevision:1} },{session});
        if (disqualifiedEntryId) {
          await models.tournament_registrations.updateOne(
            { _id: disqualifiedEntryId, status: { $nin: ['disqualified', 'withdrawn'] } },
            { $set: { status: 'disqualified' } }, { session },
          );
        }
        const changed = await models.matches.findOneAndUpdate(
          { _id: match._id, ...sequenceFilter(expectedSequence) },
          { $set: {
            ...after, ...(asManager ? {} : { activeUmpireAssignmentId: input.assignmentId }), status: 'completed', corrected: correction || Boolean(match.corrected),
            ...(scoreState ? { scoreState } : {}),
            liveUpdatedAt: now(), defaultDueAt: null, defaultAbsentSide: null,
          }, ...(live ? {} : { $unset: { scoreState: '' } }), $inc: { scoreSequence: 1 } },
          { new: true, runValidators: true, session },
        );
        if (!changed) fail(409, 'OUT_OF_ORDER', 'Match changed. Reload before correcting the result.');
        await addScoreEvent(models, session, {
          match: changed, sequence: expectedSequence + 1, actorId: user._id,
          assignmentId: input.assignmentId ?? match.activeUmpireAssignmentId ?? null, action: eventAction,
          before: match, after,
        });
        recalculation = await recalculateCategory(models, session, match.categoryId, {
          mode: correction ? (input.resetDownstream ? 'reset' : 'block') : 'skip',
          actorId: user._id, at: now(),
        });
        return changed;
      });
      recordAudit(models, user._id, match._id, 'match', correction ? 'match_result_corrected' : 'match_result_recorded', match, updated.toObject(), correction ? (input.reason ?? '') : '');
      const conflicts = await afterRecalculation(models, recalculation);
      return {
        match: updated,
        resetMatches: recalculation?.reset ?? [],
        resolvedSlots: recalculation?.resolved?.length ?? 0,
        categoryCompleted: Boolean(recalculation?.completed),
        conflicts,
      };
    },

    organizerCorrect(user, tournamentId, matchId, input) {
      return this.umpireResult(user, matchId, input, { correction: true, asManager: true, tournamentId });
    },

    runCodeExpiry: (at = now()) => runUmpireCodeExpiryJob({ models, at }),
  };
}

function recordAudit(models, actorId, targetId, targetType, action, before, after, reason = '') {
  models.admin_audit.create([auditRow(actorId, targetId, targetType, action, before, after, reason)]).catch(() => {});
}

/**
 * Correction window (new-changes.md Part 5): a completed match can be reopened by its umpire
 * until the next match on that court starts or 10 minutes pass, and only if the match it
 * feeds has not started. Otherwise the result is final.
 */
async function correctionWindowOk(models, match, at) {
  const finalMessage = 'This result is final. Corrections are allowed within 10 minutes and before the next match on the court or the fed match starts.';
  if (!match.completedAt || +at - +match.completedAt > 10 * 60000) fail(409, 'CORRECTION_WINDOW_CLOSED', finalMessage);
  if (match.scheduledAt && match.courtId) {
    const nextStarted = await models.matches.exists({
      tournamentId: match.tournamentId, courtId: match.courtId, _id: { $ne: match._id },
      scheduledAt: { $gt: match.scheduledAt }, status: { $in: ['live', 'completed', 'walkover'] },
    });
    if (nextStarted) fail(409, 'CORRECTION_WINDOW_CLOSED', finalMessage);
  }
  const categoryMatches = await models.matches.find({ categoryId: match.categoryId })
    .select('stage groupKey nextMatchId sourceGroupA sourceGroupB sourceQualifierA sourceQualifierB categoryId status').lean();
  // feeders(other) lists the matches feeding into other: match feeds other when it appears there.
  const downstream = categoryMatches.filter(other =>
    String(other._id) !== String(match._id) &&
    feeders(other, categoryMatches).some(item => String(item._id) === String(match._id)) &&
    ['live', 'completed', 'walkover'].includes(other.status));
  if (downstream.length) fail(409, 'CORRECTION_WINDOW_CLOSED', finalMessage);
}

async function expireAssignment(models, assignment, actorId) {
  const result = await models.umpire_assignments.findOneAndUpdate(
    { _id: assignment._id, status: { $in: OPEN_ASSIGNMENT_STATUSES } },
    { $set: { status: 'expired', unlockedAt: null } }, { new: true },
  );
  if (result) recordAudit(models, actorId ?? null, assignment._id, 'umpire_assignment', 'umpire_code_expired', assignment, result.toObject());
  return Boolean(result);
}

async function recordWrongAttempt(models, connection, assignment, playerId, settings, at) {
  return connection.transaction(async session => {
    const before = await models.umpire_assignments.findById(assignment._id).session(session).lean();
    if (!before || before.status !== 'active' || before.codeExpiresAt <= at) fail(410, 'UMPIRE_CODE_EXPIRED', 'Umpire code expired');
    if (before.lockedUntil && before.lockedUntil > at) fail(423, 'UMPIRE_CODE_LOCKED', 'Umpire code is locked during its cool-down', { retryAt: before.lockedUntil });
    const count = before.lockedUntil && before.lockedUntil <= at ? 1 : before.wrongAttempts + 1;
    const lockedUntil = count >= settings.wrongAttemptLimit ? new Date(+at + settings.cooldownMinutes * 60000) : null;
    const updated = await models.umpire_assignments.findOneAndUpdate(
      { _id: before._id, wrongAttempts: before.wrongAttempts, scoreRevision: before.scoreRevision ?? 0 },
      { $set: { wrongAttempts: count, lockedUntil }, $inc: { scoreRevision: 1 } },
      { new: true, session },
    );
    if (!updated) fail(409, 'CONFLICT', 'Code attempts changed; retry');
    await models.admin_audit.create([auditRow(playerId, before._id, 'umpire_assignment', 'umpire_code_attempt_failed', {
      wrongAttempts: before.wrongAttempts,
    }, { wrongAttempts: updated.wrongAttempts, lockedUntil: updated.lockedUntil })], { session });
    if (lockedUntil) {
      const managers = await models.tournament_organizers.find({
        tournamentId: before.tournamentId, status: { $ne: 'revoked' },
      }).select('userId').session(session).lean();
      await notifyUsers(models, managers.map(manager => manager.userId), `Umpire code locked after ${settings.wrongAttemptLimit} wrong attempts.`, {
        tournamentId: before.tournamentId, umpireAssignmentId: before._id,
      }, session, 'Umpire code locked');
      await models.admin_audit.create([auditRow(playerId, before._id, 'umpire_assignment', 'umpire_code_locked', null, {
        lockedUntil, wrongAttempts: updated.wrongAttempts,
      })], { session });
    }
    return updated;
  });
}

export async function runUmpireCodeExpiryJob({ models, at = new Date() }) {
  const candidates = await models.umpire_assignments.find({
    status: { $in: OPEN_ASSIGNMENT_STATUSES },
  }).sort({ codeExpiresAt: 1 }).limit(1000).lean();
  let expired = 0;
  for (const assignment of candidates) {
    const tournament = await models.tournaments.findById(assignment.tournamentId).select('status endsAt').lean();
    const shouldExpire = assignment.codeExpiresAt <= at
      || (tournament?.endsAt && tournament.endsAt <= at)
      || !tournament
      || ['cancelled', 'postponed', 'completed'].includes(tournament?.status);
    if (!shouldExpire) continue;
    const result = await models.umpire_assignments.findOneAndUpdate(
      { _id: assignment._id, status: { $in: OPEN_ASSIGNMENT_STATUSES } },
      { $set: { status: 'expired', unlockedAt: null } }, { new: true },
    );
    if (!result) continue;
    recordAudit(models, null, assignment._id, 'umpire_assignment', 'umpire_code_expired', assignment, result.toObject());
    expired += 1;
  }
  return { expired };
}

/** Shared default-expiry outcome: forfeit unless the whole side is missing (double default). */
function defaultExpiryResult(match, tournament) {
  const outcomeType = match.defaultAbsentSide === 'both' ? 'DOUBLE_DEFAULT' : 'WALKOVER';
  const winnerSide = outcomeType === 'DOUBLE_DEFAULT' ? null : match.defaultAbsentSide === 'A' ? 'B' : 'A';
  const result = scoringEngine(tournament).buildMatchResult({
    match, outcomeType, winnerSide, scoreState: null, settings: tournamentSettings(tournament),
    round: match.round, reason: 'Defaulting time expired',
  });
  return { outcomeType, winnerSide, result };
}

/**
 * Automatic walkovers for expired default timers. Safe to run repeatedly and
 * alongside the umpire flow: every write is conditional on the timer still running.
 */
export async function runDefaultTimerExpiryJob({ models, connection, at = new Date() }) {
  const due = await models.matches.find({ status: 'scheduled', defaultDueAt: { $lte: at } })
    .select('_id tournamentId categoryId defaultAbsentSide scoreSequence').lean();
  let expired = 0;
  for (const queued of due) {
    try {
      const done = await connection.transaction(async session => {
        const match = await models.matches.findOne({
          _id: queued._id, status: 'scheduled', defaultDueAt: { $lte: at },
        }).session(session).lean();
        if (!match || !match.defaultDueAt) return false;
        const tournament = await models.tournaments.findById(match.tournamentId).session(session).lean();
        if (!tournament || tournament.resultsLockedAt) return false;
        if (match.defaultAbsentSide === 'both') {
          const cleared = await models.matches.findOneAndUpdate(
            { _id: match._id, status: 'scheduled', defaultDueAt: match.defaultDueAt, ...sequenceFilter(match.scoreSequence ?? 0) },
            { $set: {
              defaultDueAt: null, defaultAbsentSide: null, defaultAbsentPlayerIds: []
            }, $inc: { scoreSequence: 1 } },
            { new: true, runValidators: true, session },
          ).lean();
          if (!cleared) return false;
          await addScoreEvent(models, session, {
            match: cleared, sequence: (match.scoreSequence ?? 0) + 1, actorId: tournament.organizerId, assignmentId: null,
            action: 'default_expired',
            before: { scoreState: match.scoreState ?? null, score: match.score ?? null, status: match.status },
            after: { scoreState: cleared.scoreState ?? null, score: cleared.score ?? null, status: 'scheduled', noResult: true },
          });
          await models.admin_audit.create([auditRow(tournament.organizerId ?? null, cleared._id, 'match', 'score_default_expired',
            { status: match.status, defaultDueAt: match.defaultDueAt },
            { status: 'scheduled', outcomeType: null }, 'Defaulting time expired with both sides absent; organizer decides')], { session });
          if (tournament.organizerId) {
            await notifyUsers(models, [tournament.organizerId],
              'Both sides missed the match. No result was recorded; please decide what happens next.',
              { tournamentId: match.tournamentId, matchId: match._id }, session, 'Default expired with no result');
          }
          emitLiveScore(cleared._id);
          return true;
        }
        const category = await models.tournament_categories.findById(match.categoryId).session(session).lean();
        tournament.scoringSettings = { ...tournament.scoringSettings, ...stageRules(category, tournament, match), roundOverrides: [] };
        const { outcomeType, result } = defaultExpiryResult(match, tournament);
        const sequence = (match.scoreSequence ?? 0) + 1;
        const updated = await models.matches.findOneAndUpdate(
          { _id: match._id, status: 'scheduled', defaultDueAt: match.defaultDueAt, ...sequenceFilter(match.scoreSequence ?? 0) },
          { $set: {
            status: 'completed', outcomeType,
            winnerRegistrationId: result.winnerRegistrationId ?? null,
            loserRegistrationId: result.loserRegistrationId ?? null,
            resultStats: result.resultStats ?? null,
            score: result.score, scoreSequence: sequence,
            defaultDueAt: null, completedAt: at, liveUpdatedAt: at,
          } },
          { new: true, runValidators: true, session },
        ).lean();
        if (!updated) return false;
        let actorId = tournament.organizerId;
        if (updated.activeUmpireAssignmentId) {
          const link = await models.umpire_assignments.findById(updated.activeUmpireAssignmentId).select('playerId').session(session).lean();
          if (link) actorId = link.playerId;
        }
        const eventAction = outcomeType === 'DOUBLE_DEFAULT' ? 'double_default' : 'walkover';
        await addScoreEvent(models, session, {
          match: updated, sequence, actorId, assignmentId: updated.activeUmpireAssignmentId ?? null,
          action: eventAction,
          before: { scoreState: match.scoreState ?? null, score: match.score ?? null, status: match.status },
          after: { scoreState: null, score: updated.score ?? null, status: 'completed', expiredByTimer: true },
        });
        await models.admin_audit.create([auditRow(actorId, updated._id, 'match', `score_${eventAction}`,
          { status: match.status, defaultDueAt: match.defaultDueAt },
          { status: 'completed', outcomeType }, 'Defaulting time expired (automatic timer)')], { session });
        if (updated.categoryId) {
          const recalculated = await recalculateCategory(models, session, updated.categoryId, { mode: 'skip', actorId, at });
          await afterRecalculation(models, recalculated);
        }
        emitLiveScore(updated._id);
        return true;
      });
      if (done) expired += 1;
    } catch {
      // A concurrent umpire write wins; the next run picks up anything left behind.
    }
  }
  return { expired };
}
