import { fail } from '../utils/http.js';
import { tournamentAccess } from '../middleware/authorization.js';
import { recordActivity } from './activity.js';
import { manilaDateTime } from './manila-time.js';

export const DEFAULT_SCORING_SETTINGS = Object.freeze({
  pointsPerGame: 21,
  winBy: 2,
  cap: 30,
  gamesPerMatch: 3,
  roundOverrides: [],
  matchDurationMinutes: { oneGame: 30, bestOfThree: 75 },
  gaps: { coinTossBriefing: 5, warmUp: 5, interval: 2, changeOfEnds: 1 },
  minimumRestMinutes: 30,
  youreNextMinutes: 30,
  umpireSettings: { wrongAttemptLimit: 5, cooldownMinutes: 15, startEarlyMinutes: 5 },
  walkoverPointCredit: { winnerPoints: 21, loserPoints: 0 },
  courtsUsed: null,
});
const ACTIVE_BOOKINGS = ['pending', 'confirmed', 'checked_in'];
const revisionQuery = (tournamentId, revision) => ({
  _id: tournamentId,
  ...(revision === 0
    ? { $or: [{ scheduleRevision: 0 }, { scheduleRevision: { $exists: false } }] }
    : { scheduleRevision: revision }),
});
const managerAccess = (models, user, tournamentId) => tournamentAccess(models, user, tournamentId);
const settingsFor = tournament => ({ ...DEFAULT_SCORING_SETTINGS, ...tournament.scoringSettings,
  matchDurationMinutes: { ...DEFAULT_SCORING_SETTINGS.matchDurationMinutes, ...tournament.scoringSettings?.matchDurationMinutes },
  gaps: { ...DEFAULT_SCORING_SETTINGS.gaps, ...tournament.scoringSettings?.gaps },
  umpireSettings: { ...DEFAULT_SCORING_SETTINGS.umpireSettings, ...tournament.scoringSettings?.umpireSettings },
});

export function estimatedMatchMinutes(tournament, match) {
  const settings = settingsFor(tournament);
  const override = settings.roundOverrides.find(item => item.round === match.round);
  const games = override?.gamesPerMatch ?? settings.gamesPerMatch;
  return (games === 1 ? settings.matchDurationMinutes.oneGame : settings.matchDurationMinutes.bestOfThree)
    + settings.gaps.coinTossBriefing + settings.gaps.warmUp
    + Math.max(0, games - 1) * (settings.gaps.interval + settings.gaps.changeOfEnds);
}

function matchOrder(left, right) {
  const stage = (left.stage === 'group' ? 0 : 1) - (right.stage === 'group' ? 0 : 1);
  return stage || (left.roundNo ?? 0) - (right.roundNo ?? 0)
    || (left.position ?? 0) - (right.position ?? 0) || String(left._id).localeCompare(String(right._id));
}

function overlaps(aStart, aEnd, bStart, bEnd) {
  return aStart < bEnd && aEnd > bStart;
}

async function entryPlayers(models, entries, session) {
  const ids = [...new Set(entries.map(String))];
  if (!ids.length) return new Map();
  const query = models.tournament_registrations.find({ _id: { $in: ids } }).select('_id playerIds teamName');
  if (session) query.session(session);
  const rows = await query.lean();
  return new Map(rows.map(entry => [String(entry._id), entry]));
}

async function involvedPlayers(models, matches, session) {
  const entries = await entryPlayers(models, matches.flatMap(match => [match.entryA, match.entryB]).filter(Boolean), session);
  return new Map(matches.map(match => [String(match._id), [...new Set(
    [match.entryA, match.entryB].flatMap(entryId => entries.get(String(entryId))?.playerIds ?? []).map(String),
  )]]));
}

function windowFor(court, startAt, endAt) {
  return court.windows.some(window => window.startAt <= startAt && window.endAt >= endAt);
}

export async function detectScheduleConflicts(models, tournamentId, matches, courts, tournament) {
  const schedule = matches.filter(match => match.status !== 'bye' && match.scheduledAt && match.courtId);
  const spanStart = schedule.length ? new Date(Math.min(...schedule.map(match => +match.scheduledAt))) : null;
  const spanEnd = schedule.length ? new Date(Math.max(...schedule.map(match => +(match.scheduledEndAt ?? match.scheduledAt)))) : null;
  const external = spanStart && spanEnd ? await models.matches.find({
    tournamentId: { $ne: tournamentId },
    status: { $in: ['scheduled', 'live'] },
    scheduledAt: { $lt: new Date(+spanEnd + 24 * 3600000), $gte: new Date(+spanStart - 24 * 3600000) },
  }).lean() : [];
  const all = [...schedule, ...external];
  const playerMap = await involvedPlayers(models, all);
  const courtById = new Map(courts.map(court => [String(court.courtListingId ?? court._id), court]));
  const conflicts = [];
  for (let i = 0; i < schedule.length; i += 1) {
    const match = schedule[i];
    const endAt = match.scheduledEndAt ?? new Date(+match.scheduledAt + estimatedMatchMinutes(tournament, match) * 60000);
    const court = courtById.get(String(match.courtId));
    if (!court || court.status !== 'active' || !windowFor(court, match.scheduledAt, endAt)) {
      conflicts.push({ type: 'outside_court_window', matchId: match._id, court: court?.name ?? 'Unknown court', startAt: match.scheduledAt, endAt });
    }
    const entryIds = [match.entryA, match.entryB].filter(Boolean).map(String);
    const playerIds = playerMap.get(String(match._id)) ?? [];
    for (let j = i + 1; j < all.length; j += 1) {
      const other = all[j];
      if (!other.scheduledAt || other.status === 'bye') continue;
      const otherEnd = other.scheduledEndAt ?? new Date(+other.scheduledAt + estimatedMatchMinutes(tournament, other) * 60000);
      if (String(match._id) !== String(other._id) && String(match.courtId) === String(other.courtId)
        && overlaps(+match.scheduledAt, +endAt, +other.scheduledAt, +otherEnd)) {
        conflicts.push({ type: 'court_double_booked', matchId: match._id, otherMatchId: other._id, courtId: match.courtId });
      }
      const sameEntry = entryIds.some(id => [other.entryA, other.entryB].some(value => String(value) === id));
      const otherPlayers = playerMap.get(String(other._id)) ?? [];
      const sharedPlayers = playerIds.filter(id => otherPlayers.includes(id));
      if (!sameEntry && !sharedPlayers.length) continue;
      if (overlaps(+match.scheduledAt, +endAt, +other.scheduledAt, +otherEnd)) {
        conflicts.push({
          type: 'player_overlap', matchId: match._id, otherMatchId: other._id,
          playerIds: sharedPlayers, entryOverlap: sameEntry,
        });
      } else {
        const restMinutes = +otherEnd <= +match.scheduledAt
          ? (+match.scheduledAt - +otherEnd) / 60000
          : (+other.scheduledAt - +endAt) / 60000;
        if (restMinutes < settingsFor(tournament).minimumRestMinutes) {
          conflicts.push({
            type: 'insufficient_rest', matchId: match._id, otherMatchId: other._id,
            playerIds: sharedPlayers, restMinutes,
          });
        }
      }
    }
  }
  return conflicts;
}

function slotStartOnWindow(window, durationMinutes, occupied, cursor) {
  let start = Math.max(+window.startAt, cursor);
  while (start + durationMinutes * 60000 <= +window.endAt) {
    const collision = occupied.find(item => overlaps(start, start + durationMinutes * 60000, +item.startAt, +item.endAt));
    if (!collision) return new Date(start);
    start = +collision.endAt;
  }
  return null;
}

async function notifyEntries(models, entries, tournament, { title, message, actionUrl }, session) {
  const ids = [...new Set(entries.flatMap(entry => entry.playerIds ?? []).map(String))];
  if (!ids.length) return;
  const notifications = ids.map(userId => ({
    userId, type: 'schedule_change', channel: 'in_app', title, message,
    related: { tournamentId: tournament._id }, actionUrl,
  }));
  await models.notifications.create(notifications, session ? { session, ordered: true } : undefined);
}

async function logSchedule(models, user, tournament, action, before, after) {
  recordActivity(models, {
    actorId: user._id, targetId: tournament._id, targetType: 'tournament',
    action, before: JSON.stringify(before ?? {}), after: JSON.stringify(after ?? {}),
  });
}

async function lockCourtListings(models, courtIds, session, requireAvailable = courtIds) {
  const available = new Set(requireAvailable.map(String));
  for (const courtId of [...new Set(courtIds.map(String))].sort()) {
    const court = await models.courts.findOneAndUpdate(
      { _id: courtId, ...(available.has(courtId) ? { status: { $in: ['available', 'booked'] } } : {}) },
      { $inc: { bookingRevision: 1 } }, { new: true, session },
    );
    if (!court) fail(409, 'CONFLICT', available.has(courtId) ? 'Linked booking court is unavailable' : 'Linked booking court no longer exists');
  }
}

export async function releaseTournamentCourtBlocks(models, tournamentId, session) {
  const blocks = await models.court_blocks.find({ tournamentId, status: 'active' }).session(session).lean();
  await lockCourtListings(models, blocks.map(block => block.courtId), session, []);
  await models.court_blocks.updateMany(
    { tournamentId, status: 'active' },
    { $set: { status: 'released', releasedAt: new Date(), releaseReason: 'tournament_cancelled_or_postponed' } },
    { session },
  );
  return blocks.length;
}

export async function releaseMatchCourtBlocks(models, matchIds, session, reason = 'draw_reset') {
  const blocks = await models.court_blocks.find({
    matchId: { $in: matchIds }, status: 'active',
  }).session(session).lean();
  await lockCourtListings(models, blocks.map(block => block.courtId), session, []);
  await models.court_blocks.updateMany(
    { matchId: { $in: matchIds }, status: 'active' },
    { $set: { status: 'released', releasedAt: new Date(), releaseReason: reason } },
    { session },
  );
  return blocks.length;
}

async function ensureBlockFree(models, bookingCourtId, startAt, endAt, session, matchId) {
  const booking = await models.bookings.exists({
    courtId: bookingCourtId, status: { $in: ACTIVE_BOOKINGS },
    startAt: { $lt: endAt }, endAt: { $gt: startAt },
  }).session(session);
  if (booking) fail(409, 'BOOKING_BLOCK_CONFLICT', `Existing booking overlaps tournament match ${matchId}`);
  const block = await models.court_blocks.exists({
    courtId: bookingCourtId, status: 'active', matchId: { $ne: matchId },
    startAt: { $lt: endAt }, endAt: { $gt: startAt },
  }).session(session);
  if (block) fail(409, 'CONFLICT', 'Tournament court slot is already blocked');
}

async function setMatchBlock(models, tournament, match, session) {
  const court = await models.tournament_courts.findOne({
    tournamentId: tournament._id, courtListingId: match.courtId, status: 'active',
  }).session(session).lean();
  const current = await models.court_blocks.findOne({ matchId: match._id, status: 'active' }).session(session).lean();
  const oldListingId = current?.courtId;
  const newListingId = court?.courtListingId;
  await lockCourtListings(models, [oldListingId, newListingId].filter(Boolean), session, newListingId ? [newListingId] : []);
  if (!court) {
    if (current) await models.court_blocks.updateOne(
      { _id: current._id, status: 'active' },
      { $set: { status: 'released', releasedAt: new Date(), releaseReason: 'match_rescheduled' } },
      { session },
    );
    return;
  }
  await ensureBlockFree(models, newListingId, match.scheduledAt, match.scheduledEndAt, session, match._id);
  await models.court_blocks.findOneAndUpdate(
    { matchId: match._id },
    { $set: {
      tournamentId: tournament._id, courtId: newListingId,
      startAt: match.scheduledAt, endAt: match.scheduledEndAt,
      status: 'active', publishedAt: tournament.schedulePublishedAt ?? new Date(),
      releasedAt: null, releaseReason: '',
    }, $setOnInsert: { createdAt: new Date() } },
    { upsert: true, new: true, runValidators: true, session },
  );
}

export function createSchedulingService(models, connection) {
  async function withRevision(user, tournamentId, expected, action) {
    await managerAccess(models, user, tournamentId);
    let result;
    const tournament = await connection.transaction(async session => {
      const current = await models.tournaments.findById(tournamentId).session(session).lean();
      if (!current) fail(404, 'NOT_FOUND', 'Tournament not found');
      if (!['open', 'closed', 'ongoing'].includes(current.status)) fail(409, 'CONFLICT', 'Tournament is not schedulable in its current status');
      const revision = current.scheduleRevision ?? 0;
      if (revision !== expected) fail(409, 'CONFLICT', 'Schedule changed; reload and retry');
      const updated = await models.tournaments.updateOne(
        revisionQuery(current._id, revision), { $inc: { scheduleRevision: 1 } }, { session },
      );
      if (!updated.modifiedCount) fail(409, 'CONFLICT', 'Schedule changed; reload and retry');
      result = await action(session, { ...current, scheduleRevision: revision + 1 });
      return current;
    });
    return { result, tournament };
  }

  return {
    getManager: async (user, tournamentId, query) => {
      const tournament = await managerAccess(models, user, tournamentId);
      const [courts, categories] = await Promise.all([
        models.tournament_courts.find({ tournamentId }).sort({ name: 1 }).lean(),
        models.tournament_categories.find({ tournamentId }).select('type gender ageGroup levelLabel drawStatus').lean(),
      ]);
      const lockedIds = categories.filter(category => category.drawStatus === 'locked').map(category => category._id);
      const categoryIds = query.categoryId
        ? lockedIds.filter(categoryId => String(categoryId) === query.categoryId)
        : lockedIds;
      const matchFilter = { tournamentId, categoryId: { $in: categoryIds } };
      if (query.courtId) matchFilter.courtId = query.courtId;
      if (query.date) {
        const start = manilaDateTime(query.date, '00:00');
        matchFilter.scheduledAt = { $gte: start, $lt: new Date(+start + 86400000) };
      }
      const matches = await models.matches.find(matchFilter).lean();
      const conflicts = await detectScheduleConflicts(models, tournament._id, matches, courts, tournament);
      const [visibleMatches, visibleTotal] = await Promise.all([
        models.matches.find(matchFilter).sort({ scheduledAt: 1, stage: 1, roundNo: 1, position: 1 })
          .skip((query.page - 1) * query.limit).limit(query.limit).lean(),
        models.matches.countDocuments(matchFilter),
      ]);
      const page = query.page;
      const pagedConflicts = conflicts.slice((page - 1) * query.limit, page * query.limit);
      return {
        tournament: { _id: tournament._id, name: tournament.name, scheduleRevision: tournament.scheduleRevision ?? 0, schedulePublishedAt: tournament.schedulePublishedAt ?? null, scoringSettings: settingsFor(tournament) },
        matches: visibleMatches,
        courts, categories, conflicts: pagedConflicts,
        meta: { page, limit: query.limit, total: visibleTotal, conflictTotal: conflicts.length },
      };
    },

    saveSettings: async (user, tournamentId, scoringSettings) => {
      const tournament = await managerAccess(models, user, tournamentId);
      if (tournament.schedulePublishedAt) fail(409, 'CONFLICT', 'Published schedule settings cannot be changed');
      const updated = await models.tournaments.findOneAndUpdate(
        { _id: tournament._id, schedulePublishedAt: null },
        { $set: { scoringSettings } }, { new: true, runValidators: true },
      );
      if (!updated) fail(409, 'CONFLICT', 'Schedule settings changed; reload and retry');
      recordActivity(models, { actorId: user._id, targetId: updated._id, targetType: 'tournament', action: 'scoring_settings_updated', after: JSON.stringify(scoringSettings) });
      return settingsFor(updated);
    },

    createCourt: async (user, tournamentId, input, scheduleRevision) => {
      const { result } = await withRevision(user, tournamentId, scheduleRevision, async session => {
        const windows = input.windows.map(window => ({
          startAt: manilaDateTime(window.date, window.startTime),
          endAt: manilaDateTime(window.date, window.endTime),
        })).sort((left, right) => +left.startAt - +right.startAt);
        if (windows.some(window => window.endAt <= window.startAt)) fail(422, 'VALIDATION_ERROR', 'Court window end must follow its start');
        if (windows.some((window, index) => index > 0 && windows[index - 1].endAt > window.startAt)) {
          fail(422, 'VALIDATION_ERROR', 'Court availability windows cannot overlap');
        }
        if (input.courtListingId && !await models.courts.exists({
          _id: input.courtListingId, status: { $in: ['available', 'booked'] },
        }).session(session)) fail(404, 'NOT_FOUND', 'Booking court not found');
        const [court] = await models.tournament_courts.create([{
          tournamentId, name: input.name, courtListingId: input.courtListingId ?? null,
          windows, status: 'active',
        }], { session });
        return court;
      });
      return result;
    },

    generate: async (user, tournamentId, scheduleRevision) => {
      const { result, tournament } = await withRevision(user, tournamentId, scheduleRevision, async (session, nextTournament) => {
        if (nextTournament.schedulePublishedAt) fail(409, 'CONFLICT', 'Published schedules must be changed by moving individual matches');
        const locked = await models.tournament_categories.find({ tournamentId, drawStatus: 'locked' }).session(session).lean();
        if (!locked.length) fail(409, 'CONFLICT', 'Lock at least one category draw before generating a schedule');
        const categoryIds = locked.map(category => category._id);
        const [matches, activeCourts] = await Promise.all([
          models.matches.find({ categoryId: { $in: categoryIds }, status: { $ne: 'bye' } }).session(session).lean(),
          models.tournament_courts.find({ tournamentId, status: 'active' }).sort({ _id: 1 }).session(session).lean(),
        ]);
        const courts = activeCourts.slice(0, settingsFor(nextTournament).courtsUsed ?? activeCourts.length);
        if (!courts.length || courts.every(court => !court.windows.length)) fail(409, 'CONFLICT', 'Add active courts and availability windows first');
        const slots = [];
        const occupiedByCourt = new Map();
        for (const court of courts) {
          occupiedByCourt.set(String(court._id), []);
          for (const window of court.windows) slots.push({
            court, window, cursor: +window.startAt, occupied: occupiedByCourt.get(String(court._id)),
          });
        }
        slots.sort((a, b) => +a.window.startAt - +b.window.startAt || String(a.court._id).localeCompare(String(b.court._id)));
        for (const match of matches.filter(item => item.scheduleLocked && item.scheduledAt && item.scheduledEndAt)) {
          const slot = slots.find(item => String(item.court.courtListingId ?? item.court._id) === String(match.courtId)
            && item.window.startAt <= match.scheduledAt && item.window.endAt >= match.scheduledEndAt);
          if (slot) slot.occupied.push({ startAt: match.scheduledAt, endAt: match.scheduledEndAt });
        }
        const assignments = [];
        for (const match of matches.sort(matchOrder)) {
          if (match.scheduleLocked && match.scheduledAt) {
            assignments.push(match);
            continue;
          }
          const duration = estimatedMatchMinutes(nextTournament, match);
          const candidates = slots.map(slot => ({ slot, start: slotStartOnWindow(slot.window, duration, slot.occupied, slot.cursor) }))
            .filter(item => item.start)
            .sort((a, b) => +a.start - +b.start);
          if (!candidates.length) fail(422, 'SCHEDULE_FULL', `No court window fits ${match.round} · ${match.matchNumber}`);
          const { slot, start } = candidates[0];
          const end = new Date(+start + duration * 60000);
          const assignment = {
            ...match, courtId: slot.court.courtListingId ?? slot.court._id,
            tournamentCourtId: slot.court._id, scheduledAt: start, scheduledEndAt: end,
          };
          slot.cursor = +end;
          slot.occupied.push({ startAt: start, endAt: end });
          assignments.push(assignment);
        }
        const assignmentsById = new Map(assignments.map(match => [String(match._id), match]));
        const checks = matches.map(match => assignmentsById.get(String(match._id)));
        const conflicts = await detectScheduleConflicts(models, tournamentId, checks, courts, nextTournament);
        if (conflicts.length) fail(409, 'SCHEDULE_CONFLICTS', `Schedule generation found ${conflicts.length} conflict(s)`);
        for (const match of assignments) {
          const source = matches.find(item => String(item._id) === String(match._id));
          if (!source || source.scheduleLocked) continue;
          await models.matches.updateOne({ _id: match._id }, { $set: {
            courtId: match.courtId, scheduledAt: match.scheduledAt, scheduledEndAt: match.scheduledEndAt,
          } }, { session });
        }
        return { count: assignments.length };
      });
      await logSchedule(models, user, tournament, 'schedule_generated', {}, result);
      return { ...result, scheduleRevision: (tournament.scheduleRevision ?? 0) + 1 };
    },

    edit: async (user, tournamentId, matchId, input) => {
      const { result, tournament } = await withRevision(user, tournamentId, input.scheduleRevision, async (session, nextTournament) => {
        const match = await models.matches.findOne({ _id: matchId, tournamentId, status: { $nin: ['bye', 'completed', 'live', 'walkover', 'cancelled'] } }).session(session).lean();
        if (!match) fail(404, 'NOT_FOUND', 'Scheduled match not found');
        if (!await models.tournament_categories.exists({
          _id: match.categoryId, tournamentId, drawStatus: 'locked',
        }).session(session)) fail(409, 'CONFLICT', 'Only matches from locked draws can be scheduled');
        const court = await models.tournament_courts.findOne({ _id: input.courtId, tournamentId, status: 'active' }).session(session).lean();
        if (!court) fail(404, 'NOT_FOUND', 'Active tournament court not found');
        const scheduledAt = manilaDateTime(input.date, input.startTime);
        const scheduledEndAt = new Date(+scheduledAt + estimatedMatchMinutes(nextTournament, match) * 60000);
        if (!windowFor(court, scheduledAt, scheduledEndAt)) fail(409, 'CONFLICT', 'Match is outside this court’s availability window');
        const previous = { courtId: match.courtId, scheduledAt: match.scheduledAt, scheduledEndAt: match.scheduledEndAt };
        const updated = await models.matches.findOneAndUpdate(
          { _id: match._id, tournamentId },
          {
            $set: {
              courtId: court.courtListingId ?? court._id, scheduledAt, scheduledEndAt,
              scheduleLocked: input.locked,
            },
            ...(nextTournament.schedulePublishedAt ? { $push: { scheduleHistory: { ...previous, changedAt: new Date(), changedBy: user._id } } } : {}),
          },
          { new: true, runValidators: true, session },
        );
        const lockedCategoryIds = await models.tournament_categories.find({ tournamentId, drawStatus: 'locked' }).distinct('_id').session(session);
        const all = await models.matches.find({ tournamentId, categoryId: { $in: lockedCategoryIds } }).session(session).lean();
        const courts = await models.tournament_courts.find({ tournamentId }).session(session).lean();
        const conflicts = await detectScheduleConflicts(models, tournamentId, all, courts, nextTournament);
        if (conflicts.length) fail(409, 'SCHEDULE_CONFLICTS', `Change creates ${conflicts.length} schedule conflict(s)`);
        if (nextTournament.schedulePublishedAt) await setMatchBlock(models, nextTournament, updated, session);
        if (nextTournament.schedulePublishedAt) {
          const entries = await entryPlayers(models, [updated.entryA, updated.entryB].filter(Boolean), session);
          await notifyEntries(models, [...entries.values()], nextTournament, {
            title: 'Schedule changed', message: `${updated.round} has a new time or court.`,
            actionUrl: `/player/tournaments/${tournamentId}/schedule`,
          }, session);
        }
        return { match: updated, previous };
      });
      await logSchedule(models, user, tournament, 'match_rescheduled', result.previous, result.match);
      if (tournament.schedulePublishedAt) recordActivity(models, {
        actorId: user._id, targetId: result.match._id, targetType: 'match', action: 'court_block_updated',
        before: JSON.stringify(result.previous), after: JSON.stringify({ courtId: result.match.courtId, scheduledAt: result.match.scheduledAt }),
      });
      return { ...result.match.toObject(), scheduleRevision: (tournament.scheduleRevision ?? 0) + 1 };
    },

    swap: async (user, tournamentId, input) => {
      const { result, tournament } = await withRevision(user, tournamentId, input.scheduleRevision, async (session, nextTournament) => {
        const [first, second] = await Promise.all([
          models.matches.findOne({ _id: input.firstMatchId, tournamentId, status: 'scheduled' }).session(session).lean(),
          models.matches.findOne({ _id: input.secondMatchId, tournamentId, status: 'scheduled' }).session(session).lean(),
        ]);
        if (!first || !second || first.scheduleLocked || second.scheduleLocked) fail(409, 'CONFLICT', 'Choose two unlocked scheduled matches');
        const involvedLockedCategories = await models.tournament_categories.find({
          tournamentId, drawStatus: 'locked', _id: { $in: [first.categoryId, second.categoryId] },
        }).distinct('_id').session(session);
        if (involvedLockedCategories.length !== new Set([String(first.categoryId), String(second.categoryId)]).size) {
          fail(409, 'CONFLICT', 'Only matches from locked draws can be scheduled');
        }
        if (!first.scheduledAt || !second.scheduledAt) fail(409, 'CONFLICT', 'Both matches need a schedule');
        const a = { courtId: first.courtId, scheduledAt: first.scheduledAt, scheduledEndAt: first.scheduledEndAt };
        const b = { courtId: second.courtId, scheduledAt: second.scheduledAt, scheduledEndAt: second.scheduledEndAt };
        await models.matches.updateOne({ _id: first._id }, { $set: b }, { session });
        await models.matches.updateOne({ _id: second._id }, { $set: a }, { session });
        const lockedCategoryIds = await models.tournament_categories.find({ tournamentId, drawStatus: 'locked' }).distinct('_id').session(session);
        const all = await models.matches.find({ tournamentId, categoryId: { $in: lockedCategoryIds } }).session(session).lean();
        const courts = await models.tournament_courts.find({ tournamentId }).session(session).lean();
        if ((await detectScheduleConflicts(models, tournamentId, all, courts, nextTournament)).length) fail(409, 'SCHEDULE_CONFLICTS', 'Swap creates schedule conflicts');
        if (nextTournament.schedulePublishedAt) {
          const blocks = await models.court_blocks.find({
            matchId: { $in: [first._id, second._id] }, status: 'active',
          }).session(session).lean();
          await lockCourtListings(models, blocks.map(block => block.courtId), session, []);
          await models.court_blocks.updateMany(
            { matchId: { $in: [first._id, second._id] }, status: 'active' },
            { $set: { status: 'released', releasedAt: new Date(), releaseReason: 'matches_swapped' } },
            { session },
          );
          for (const match of [first, second]) {
            await models.matches.updateOne({ _id: match._id }, { $push: { scheduleHistory: {
              courtId: match.courtId, scheduledAt: match.scheduledAt, scheduledEndAt: match.scheduledEndAt,
              changedAt: new Date(), changedBy: user._id,
            } } }, { session });
            await setMatchBlock(models, nextTournament, { ...match, ...(String(match._id) === String(first._id) ? b : a) }, session);
            const entries = await entryPlayers(models, [match.entryA, match.entryB].filter(Boolean), session);
            await notifyEntries(models, [...entries.values()], nextTournament, {
              title: 'Schedule changed', message: `${match.round} was moved to a different court or time.`,
              actionUrl: `/player/tournaments/${tournamentId}/schedule`,
            }, session);
          }
        }
        return { matches: [first._id, second._id] };
      });
      await logSchedule(models, user, tournament, 'matches_swapped', {}, result);
      if (tournament.schedulePublishedAt) for (const matchId of result.matches) recordActivity(models, {
        actorId: user._id, targetId: matchId, targetType: 'match', action: 'court_block_updated',
      });
      return { ...result, scheduleRevision: (tournament.scheduleRevision ?? 0) + 1 };
    },

    getConflicts: async (user, tournamentId, query) => {
      const tournament = await managerAccess(models, user, tournamentId);
      const [matches, courts] = await Promise.all([
        models.matches.find({ tournamentId }).lean(),
        models.tournament_courts.find({ tournamentId }).lean(),
      ]);
      const all = await detectScheduleConflicts(models, tournamentId, matches, courts, tournament);
      return { data: all.slice((query.page - 1) * query.limit, query.page * query.limit), meta: { page: query.page, limit: query.limit, total: all.length } };
    },

    publish: async (user, tournamentId, scheduleRevision) => {
      const { result, tournament } = await withRevision(user, tournamentId, scheduleRevision, async (session, nextTournament) => {
        if (nextTournament.schedulePublishedAt) fail(409, 'CONFLICT', 'Schedule is already published');
        const lockedIds = await models.tournament_categories.find({ tournamentId, drawStatus: 'locked' }).distinct('_id').session(session);
        const [matches, courts] = await Promise.all([
          models.matches.find({ tournamentId, categoryId: { $in: lockedIds }, status: { $ne: 'bye' } }).session(session).lean(),
          models.tournament_courts.find({ tournamentId, status: 'active' }).session(session).lean(),
        ]);
        if (!matches.length) fail(409, 'CONFLICT', 'No played matches are ready to publish');
        if (matches.some(match => !match.scheduledAt || !match.courtId)) fail(409, 'CONFLICT', 'Schedule every played match before publishing');
        const conflicts = await detectScheduleConflicts(models, tournamentId, matches, courts, nextTournament);
        if (conflicts.length) fail(409, 'SCHEDULE_CONFLICTS', `Resolve ${conflicts.length} schedule conflict(s) before publishing`);
        for (const match of matches) {
          await setMatchBlock(models, { ...nextTournament, schedulePublishedAt: new Date() }, match, session);
        }
        const [entries] = await Promise.all([
          models.tournament_registrations.find({ _id: { $in: matches.flatMap(match => [match.entryA, match.entryB]).filter(Boolean) } })
            .select('playerIds').session(session).lean(),
          models.tournaments.updateOne({ _id: tournamentId }, { $set: { schedulePublishedAt: new Date() } }, { session }),
        ]);
        await notifyEntries(models, entries, nextTournament, {
          title: 'Tournament schedule published', message: 'Your match times and courts are now available.',
          actionUrl: `/player/tournaments/${tournamentId}/schedule`,
        }, session);
        return {
          matchCount: matches.length, publishedAt: new Date(),
          blockedMatchIds: matches.filter(match => courts.some(court =>
            String(court.courtListingId) === String(match.courtId),
          )).map(match => match._id),
        };
      });
      await logSchedule(models, user, tournament, 'schedule_published', {}, result);
      for (const matchId of result.blockedMatchIds) recordActivity(models, {
        actorId: user._id, targetId: matchId, targetType: 'match', action: 'court_block_created',
      });
      return { ...result, scheduleRevision: (tournament.scheduleRevision ?? 0) + 1 };
    },

    cancelCourt: async (user, tournamentId, courtId, scheduleRevision) => {
      const { result, tournament } = await withRevision(user, tournamentId, scheduleRevision, async (session, nextTournament) => {
        const court = await models.tournament_courts.findOneAndUpdate(
          { _id: courtId, tournamentId, status: 'active' },
          { $set: { status: 'cancelled' } }, { new: true, session },
        );
        if (!court) fail(404, 'NOT_FOUND', 'Active tournament court not found');
        const lockedCategoryIds = await models.tournament_categories.find({
          tournamentId, drawStatus: 'locked',
        }).distinct('_id').session(session);
        const matches = await models.matches.find({
          tournamentId, categoryId: { $in: lockedCategoryIds },
          courtId: court.courtListingId ?? court._id, status: 'scheduled',
        }).session(session).lean();
        for (const match of matches) {
          if (nextTournament.schedulePublishedAt) await models.matches.updateOne(
            { _id: match._id }, { $push: { scheduleHistory: {
              courtId: match.courtId, scheduledAt: match.scheduledAt,
              scheduledEndAt: match.scheduledEndAt, changedAt: new Date(), changedBy: user._id,
            } } }, { session },
          );
          await models.matches.updateOne({ _id: match._id }, { $set: { courtId: null, scheduledAt: null, scheduledEndAt: null } }, { session });
          const block = await models.court_blocks.findOne({ matchId: match._id, status: 'active' }).session(session).lean();
          if (block) {
            await lockCourtListings(models, [block.courtId], session, []);
            await models.court_blocks.updateOne({ _id: block._id }, { $set: { status: 'released', releasedAt: new Date(), releaseReason: 'court_cancelled' } }, { session });
          }
        }
        const entries = await models.tournament_registrations.find({
          _id: { $in: matches.flatMap(match => [match.entryA, match.entryB]).filter(Boolean) },
        }).select('playerIds').session(session).lean();
        await notifyEntries(models, entries, nextTournament, {
          title: 'Tournament court cancelled', message: `${court.name} was cancelled. Affected matches need a new court and time.`,
          actionUrl: `/player/tournaments/${tournamentId}/schedule`,
        }, session);
        return { court, affectedMatches: matches };
      });
      await logSchedule(models, user, tournament, 'tournament_court_cancelled', {}, {
        courtId, affectedMatches: result.affectedMatches.map(match => match._id),
      });
      if (tournament.schedulePublishedAt) for (const match of result.affectedMatches) recordActivity(models, {
        actorId: user._id, targetId: match._id, targetType: 'match', action: 'court_block_released',
        before: JSON.stringify({ courtId: match.courtId, scheduledAt: match.scheduledAt }),
        after: JSON.stringify({ courtId: null, scheduledAt: null }),
      });
      return { ...result, scheduleRevision: (tournament.scheduleRevision ?? 0) + 1 };
    },

    getPlayerSchedule: async (user, tournamentId, query) => {
      const tournament = await models.tournaments.findOne({
        _id: tournamentId, schedulePublishedAt: { $type: 'date' },
        status: { $in: ['open', 'closed', 'ongoing', 'completed'] },
      }).lean();
      if (!tournament) fail(404, 'NOT_FOUND', 'Published schedule not found');
      const lockedCategoryIds = await models.tournament_categories.find({ tournamentId, drawStatus: 'locked' }).distinct('_id');
      const categoryIds = query.categoryId
        ? lockedCategoryIds.filter(categoryId => String(categoryId) === query.categoryId)
        : lockedCategoryIds;
      const filter = {
        tournamentId, categoryId: { $in: categoryIds }, scheduledAt: { $type: 'date' },
        status: { $in: ['scheduled', 'live', 'completed', 'walkover'] },
      };
      if (query.courtId) filter.courtId = query.courtId;
      if (query.date) {
        const start = manilaDateTime(query.date, '00:00');
        const end = new Date(+start + 86400000);
        filter.scheduledAt = { $gte: start, $lt: end };
      }
      if (query.q) {
        const escape = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const terms = query.q.trim().split(/\s+/).map(term => new RegExp(escape(term), 'i'));
        const users = await models.users.find({
          $and: terms.map(regex => ({ $or: [{ 'profile.firstName': regex }, { 'profile.lastName': regex }] })),
        }).select('_id').lean();
        const regex = new RegExp(escape(query.q.trim()), 'i');
        const entries = await models.tournament_registrations.find({
          tournamentId, $or: [
            { teamName: regex },
            { playerIds: { $in: users.map(item => item._id) } },
          ],
        }).select('_id').lean();
        filter.registrationIds = { $in: entries.map(item => item._id) };
      }
      const matches = await models.matches.find(filter).sort({ scheduledAt: 1, _id: 1 })
        .skip((query.page - 1) * query.limit).limit(query.limit).lean();
      const [total, courts, categories, entries] = await Promise.all([
        models.matches.countDocuments(filter),
        models.tournament_courts.find({ tournamentId }).select('_id courtListingId name').lean(),
        models.tournament_categories.find({ tournamentId }).select('type gender ageGroup levelLabel').lean(),
        entryPlayers(models, matches.flatMap(match => [match.entryA, match.entryB]).filter(Boolean)),
      ]);
      const userIds = [...new Set([...entries.values()].flatMap(entry => entry.playerIds.map(String)))];
      const users = await models.users.find({ _id: { $in: userIds } }).select('profile.firstName profile.lastName').lean();
      const nameById = new Map(users.map(item => [String(item._id), `${item.profile.firstName} ${item.profile.lastName}`.trim()]));
      const courtNameById = new Map(courts.map(court => [String(court.courtListingId ?? court._id), court.name]));
      const courtIds = courts.map(court => ({
        id: court.courtListingId ?? court._id, name: court.name,
      }));
      return {
        tournament: tournament.name,
        filters: {
          categories: categories.map(category => ({
            id: category._id,
            name: [
              { mens: "Men's", womens: "Women's", mixed: 'Mixed' }[category.gender],
              category.type === 'doubles' ? 'Doubles' : 'Singles', category.ageGroup, category.levelLabel,
            ].filter(Boolean).join(' · '),
          })),
          courts: courtIds,
        },
        data: matches.map(match => ({
          scheduledAt: match.scheduledAt,
          court: courtNameById.get(String(match.courtId)) ?? 'Court',
          sides: [match.entryA, match.entryB].map(entryId => {
            const entry = entries.get(String(entryId));
            if (!entry) return 'TBD';
            const names = entry.playerIds.map(id => nameById.get(String(id))).filter(Boolean);
            return { names, team: entry.teamName || 'None' };
          }),
        })),
        meta: { page: query.page, limit: query.limit, total },
      };
    },

    getMyMatches: async (user, query) => {
      const entries = await models.tournament_registrations.find({ playerIds: user._id }).select('_id').lean();
      const entryIds = entries.map(entry => entry._id);
      const tournamentIds = await models.tournaments.find({
        schedulePublishedAt: { $type: 'date' }, status: { $in: ['open', 'closed', 'ongoing', 'completed'] },
      }).distinct('_id');
      const lockedCategoryIds = await models.tournament_categories.find({
        tournamentId: { $in: tournamentIds }, drawStatus: 'locked',
      }).distinct('_id');
      const filter = {
        tournamentId: { $in: tournamentIds }, categoryId: { $in: lockedCategoryIds },
        registrationIds: { $in: entryIds },
        scheduledAt: { $type: 'date' }, status: { $in: ['scheduled', 'live', 'completed', 'walkover'] },
      };
      if (query.section === 'upcoming') filter.scheduledAt = { $gte: new Date() };
      else filter.scheduledAt = { $lt: new Date() };
      const [matches, total] = await Promise.all([
        models.matches.find(filter).sort({ scheduledAt: query.section === 'upcoming' ? 1 : -1 })
          .skip((query.page - 1) * query.limit).limit(query.limit).lean(),
        models.matches.countDocuments(filter),
      ]);
      const next = await models.matches.findOne({
        ...filter, status: { $in: ['scheduled', 'live'] }, scheduledAt: { $gte: new Date() },
      }).sort({ scheduledAt: 1 }).lean();
      const allMatches = [...matches, ...(next && !matches.some(match => String(match._id) === String(next._id)) ? [next] : [])];
      const allEntryIds = [...new Set(allMatches.flatMap(match => [match.entryA, match.entryB]).filter(Boolean).map(String))];
      const [entryRows, playerIds, tournaments, courts, tournamentCourts] = await Promise.all([
        models.tournament_registrations.find({ _id: { $in: allEntryIds } }).select('_id playerIds teamName').lean(),
        models.tournament_registrations.find({ _id: { $in: allEntryIds } }).distinct('playerIds'),
        models.tournaments.find({ _id: { $in: allMatches.map(match => match.tournamentId) } }).select('name').lean(),
        models.courts.find({}).select('name').lean(),
        models.tournament_courts.find({ tournamentId: { $in: allMatches.map(match => match.tournamentId) } }).select('_id courtListingId name').lean(),
      ]);
      const users = await models.users.find({ _id: { $in: playerIds } }).select('profile.firstName profile.lastName').lean();
      const entryById = new Map(entryRows.map(entry => [String(entry._id), entry]));
      const nameById = new Map(users.map(item => [String(item._id), `${item.profile?.firstName ?? ''} ${item.profile?.lastName ?? ''}`.trim()]));
      const tournamentById = new Map(tournaments.map(item => [String(item._id), item.name]));
      const courtNames = new Map(courts.map(item => [String(item._id), item.name]));
      for (const item of tournamentCourts) courtNames.set(String(item.courtListingId ?? item._id), item.name);
      const myEntries = new Set(entryIds.map(String));
      const present = match => {
        const mySideIndex = [match.entryA, match.entryB].findIndex(entryId => myEntries.has(String(entryId)));
        const sides = [match.entryA, match.entryB].map(entryId => {
          const entry = entryById.get(String(entryId));
          return {
            names: (entry?.playerIds ?? []).map(playerId => nameById.get(String(playerId))).filter(Boolean),
            team: entry?.teamName || 'None',
          };
        });
        return {
          tournament: tournamentById.get(String(match.tournamentId)) ?? 'Tournament',
          scheduledAt: match.scheduledAt, court: courtNames.get(String(match.courtId)) ?? 'Court',
          team: sides[mySideIndex]?.team ?? 'None',
          opponent: sides[mySideIndex === 0 ? 1 : 0]?.names ?? [],
          opponentTeam: sides[mySideIndex === 0 ? 1 : 0]?.team ?? 'None',
          status: match.status, next: String(match._id) === String(next?._id),
        };
      };
      return {
        data: matches.map(present),
        nextMatch: next ? present(next) : null,
        meta: { page: query.page, limit: query.limit, total },
      };
    },

    cancelTournamentBlocks: (tournamentId, session) => releaseTournamentCourtBlocks(models, tournamentId, session),
  };
}

export async function runScheduleReminderJob({ models, now = new Date() }) {
  const matches = await models.matches.find({
    status: 'scheduled',
    scheduledAt: { $gte: now, $lte: new Date(+now + 24 * 60 * 60000) },
    youreNextNotifiedAt: null, courtId: { $ne: null },
    // Knockout placeholders are skipped until both slots resolve, so both sides get the reminder.
    entryA: { $ne: null }, entryB: { $ne: null },
  }).sort({ scheduledAt: 1 }).limit(500).lean();
  let sent = 0;
  for (const match of matches) {
    const tournament = await models.tournaments.findOne({
      _id: match.tournamentId, schedulePublishedAt: { $type: 'date' },
    }).select('name scoringSettings').lean();
    if (!tournament) continue;
    const leadMinutes = settingsFor(tournament).youreNextMinutes;
    const nextByTime = +match.scheduledAt - +now <= leadMinutes * 60000;
    const previousLive = await models.matches.exists({
      _id: { $ne: match._id }, courtId: match.courtId, status: 'live',
      scheduledAt: { $lt: match.scheduledAt },
    });
    const recentlyCompleted = await models.matches.exists({
      _id: { $ne: match._id }, courtId: match.courtId, status: 'completed',
      scheduledAt: { $lt: match.scheduledAt }, updatedAt: { $gte: new Date(+now - 30 * 60000) },
    });
    const earlierScheduled = await models.matches.exists({
      _id: { $ne: match._id }, courtId: match.courtId, status: 'scheduled',
      scheduledAt: { $lt: match.scheduledAt },
    });
    if (!nextByTime && (earlierScheduled || (!previousLive && !recentlyCompleted))) continue;
    const entries = await entryPlayers(models, [match.entryA, match.entryB].filter(Boolean));
    const userIds = [...new Set([...entries.values()].flatMap(entry => entry.playerIds.map(String)))];
    if (!userIds.length) continue;
    const notified = await models.tournaments.db.transaction(async session => {
      const claimed = await models.matches.findOneAndUpdate(
        { _id: match._id, status: 'scheduled', youreNextNotifiedAt: null },
        { $set: { youreNextNotifiedAt: now } }, { new: true, session },
      );
      if (!claimed) return false;
      await models.notifications.create(userIds.map(userId => ({
        userId, type: 'match', channel: 'in_app', title: "You're next",
        message: `${tournament.name}: ${match.round} is next on its court or starts soon.`,
        related: { tournamentId: match.tournamentId, matchId: match._id },
        actionUrl: `/player/tournaments/${match.tournamentId}/schedule`,
      })), { session, ordered: true });
      return true;
    });
    if (notified) sent += 1;
  }
  return { reminders: sent };
}
