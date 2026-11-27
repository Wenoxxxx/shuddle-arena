import { playerName, rosterName } from '../../../shared/player-name.mjs';
import { previewMatches } from './draws.js';
import { changeDay, fitOptions, followingDay } from './court-planner.js';
import { scoringLockReason, stageRules } from './category-formats.js';
import { planSchedule, feeders } from './schedule-plan.js';
import { fail } from '../utils/http.js';
import { assertStageFormatsForSport } from './sports.js';
import { tournamentAccess } from '../middleware/authorization.js';
import { recordActivity } from './activity.js';
import { manilaDateTime, manilaDayKey, manilaParts } from './manila-time.js';

export const DEFAULT_SCORING_SETTINGS = Object.freeze({
  pointsPerGame: 21,
  winBy: 2,
  cap: 30,
  gamesPerMatch: 3,
  roundOverrides: [],
  restRequired: true,
  youreNextMinutes: 30,
  umpireSettings: { wrongAttemptLimit: 5, cooldownMinutes: 15, defaultTimerMinutes: 5 },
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
  umpireSettings: { ...DEFAULT_SCORING_SETTINGS.umpireSettings, ...tournament.scoringSettings?.umpireSettings },
});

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

const matchLabel = match => [match.round, match.matchNumber].filter(Boolean).join(' · ') || 'a match';
const manilaShort = value => {
  const parts = manilaParts(new Date(value));
  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}`;
};

export async function detectScheduleConflicts(models, tournamentId, matches, courts, tournament) {
  const schedule = matches.filter(match => match.status !== 'bye' && match.scheduledAt && match.courtId);
  const spanStart = schedule.length ? new Date(Math.min(...schedule.map(match => +match.scheduledAt))) : null;
  const spanEnd = schedule.length ? new Date(Math.max(...schedule.map(match => +(match.scheduledEndAt ?? match.scheduledAt)))) : null;
  const external = spanStart && spanEnd ? await models.matches.find({
    tournamentId: { $ne: tournamentId },
    status: { $in: ['scheduled', 'live'] },
    scheduledAt: { $lt: new Date(+spanEnd + 24 * 3600000), $gte: new Date(+spanStart - 24 * 3600000) },
  }).lean() : [];
  const categories = await models.tournament_categories.find({_id:{$in:schedule.map(m=>m.categoryId).filter(Boolean)}}).select('stageFormats legacyRoundFormats').lean();
  const formats = new Map(categories.map(c=>[String(c._id),c]));
  const all = [...schedule, ...external];
  const playerMap = await involvedPlayers(models, all);
  const courtById = new Map(courts.map(court => [String(court.courtListingId ?? court._id), court]));
  const labelById = new Map(all.map(match => [String(match._id), matchLabel(match)]));
  const conflicts = [];
  for (let i = 0; i < schedule.length; i += 1) {
    const match = schedule[i];
    const label = labelById.get(String(match._id));
    const category = formats.get(String(match.categoryId));
    const slotMinutes = stageRules(category,tournament,match).slotMinutes;
    const endAt = match.scheduledEndAt ?? new Date(+match.scheduledAt + slotMinutes * 60000);
    if (category?.stageFormats && !tournament.schedulePublishedAt && (+endAt - +match.scheduledAt) !== slotMinutes * 60000) {
      conflicts.push({type:'slot_length_changed',matchId:match._id,slotMinutes,
        message:`${label} is ${(+endAt - +match.scheduledAt) / 60000} minutes long, but its category slot is ${slotMinutes} minutes. Regenerate or move it to fit the slot.`});
    }
    const court = courtById.get(String(match.courtId));
    if (!court || court.status !== 'active' || !windowFor(court, match.scheduledAt, endAt)) {
      conflicts.push({ type: 'outside_court_window', matchId: match._id, court: court?.name ?? 'Unknown court', startAt: match.scheduledAt, endAt,
        message:`${label} (${manilaShort(match.scheduledAt)} Manila) is outside ${court?.name ?? 'its court'}'s available hours.` });
    }
    for (const parent of feeders(match, matches)) {
      const parentEnd = parent.scheduledEndAt ? +parent.scheduledEndAt : null;
      // One-slot buffer between a feeder and the match it feeds (one slot of the placed match).
      if (!parentEnd || parentEnd + slotMinutes * 60000 > +match.scheduledAt) {
        conflicts.push({ type: 'feeder_not_finished', matchId: match._id, otherMatchId: parent._id,
          message:`${label} starts before its feeder ${labelById.get(String(parent._id))} finishes. It needs one full ${slotMinutes}-minute slot after the feeder.` });
      }
    }
    const entryIds = [match.entryA, match.entryB].filter(Boolean).map(String);
    const playerIds = playerMap.get(String(match._id)) ?? [];
    for (let j = i + 1; j < all.length; j += 1) {
      const other = all[j];
      if (!other.scheduledAt || other.status === 'bye') continue;
      const otherEnd = other.scheduledEndAt ?? new Date(+other.scheduledAt + stageRules(null, tournament, other).slotMinutes * 60000);
      if (String(match._id) !== String(other._id) && String(match.courtId) === String(other.courtId)
        && overlaps(+match.scheduledAt, +endAt, +other.scheduledAt, +otherEnd)) {
        conflicts.push({ type: 'court_double_booked', matchId: match._id, otherMatchId: other._id, courtId: match.courtId,
          message:`${label} overlaps ${labelById.get(String(other._id))} on ${courtById.get(String(match.courtId))?.name ?? 'the same court'}.` });
      }
      const sameEntry = entryIds.some(id => [other.entryA, other.entryB].some(value => String(value) === id));
      const otherPlayers = playerMap.get(String(other._id)) ?? [];
      const sharedPlayers = playerIds.filter(id => otherPlayers.includes(id));
      if (!sameEntry && !sharedPlayers.length) continue;
      if (overlaps(+match.scheduledAt, +endAt, +other.scheduledAt, +otherEnd)) {
        conflicts.push({
          type: 'player_overlap', matchId: match._id, otherMatchId: other._id,
          playerIds: sharedPlayers, entryOverlap: sameEntry,
          message:`${label} overlaps ${labelById.get(String(other._id))} for the same player.`,
        });
      } else {
        const restMinutes = +otherEnd <= +match.scheduledAt
          ? (+match.scheduledAt - +otherEnd) / 60000
          : (+other.scheduledAt - +endAt) / 60000;
        const previousSlot = +otherEnd <= +match.scheduledAt ? (+otherEnd - +other.scheduledAt) / 60000 : (+endAt - +match.scheduledAt) / 60000;
        if (settingsFor(tournament).restRequired && restMinutes < previousSlot) {
          conflicts.push({
            type: 'insufficient_rest', matchId: match._id, otherMatchId: other._id,
            playerIds: sharedPlayers, restMinutes,
            message:`${label} leaves only ${restMinutes} minutes of rest around ${labelById.get(String(other._id))} (needs one full slot of ${previousSlot} minutes).`,
          });
        }
      }
    }
  }
  return conflicts.map(conflict => ({
    ...conflict,
    match: labelById.get(String(conflict.matchId)),
    otherMatch: conflict.otherMatchId ? labelById.get(String(conflict.otherMatchId)) : null,
  }));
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
      { $inc: { bookingRevision: 1 } }, { new: true, session, timestamps: false },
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

async function ensureBlockFree(models, bookingCourtId, startAt, endAt, session, matchId, tournamentId) {
  const booking = await models.bookings.exists({
    courtId: bookingCourtId, status: { $in: ACTIVE_BOOKINGS },
    startAt: { $lt: endAt }, endAt: { $gt: startAt },
  }).session(session);
  if (booking) fail(409, 'BOOKING_BLOCK_CONFLICT', `Existing booking overlaps tournament match ${matchId}`);
  const block = await models.court_blocks.exists({
    courtId: bookingCourtId, status: 'active',
    $or: [{ tournamentId: { $ne: tournamentId } }, ...(matchId ? [{ matchId: { $exists:true, $ne:matchId } }] : [])],
    startAt: { $lt: endAt }, endAt: { $gt: startAt },
  }).session(session);
  if (block) fail(409, 'CONFLICT', 'Tournament court slot is already blocked');
}

async function syncDayBlocks(models,tournament,courts,session) {
  for (const court of courts.filter(c => c.dayPlanned && c.courtListingId)) {
    await lockCourtListings(models,[court.courtListingId],session,court.status === 'active' ? [court.courtListingId] : []);
    await models.court_blocks.deleteMany({tournamentCourtId:court._id,matchId:{ $exists:false }},{session});
    if (court.status !== 'active') continue;
    for (const window of court.windows) {
      await ensureBlockFree(models,court.courtListingId,window.startAt,window.endAt,session,null,tournament._id);
      await models.court_blocks.create([{ tournamentId:tournament._id,tournamentCourtId:court._id,courtId:court.courtListingId,
        ...window,status:'active',publishedAt:tournament.schedulePublishedAt ?? new Date() }],{session});
    }
  }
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
  await ensureBlockFree(models, newListingId, match.scheduledAt, match.scheduledEndAt, session, match._id, tournament._id);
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
  /** First slot for one match that satisfies every hard rule; all other placed matches stay fixed. */
  async function earliestPlacement(tournament, session, matchId) {
    const input = await plannerInput(tournament, session, true);
    const target = input.matches.find(match => String(match._id) === String(matchId));
    if (!target || !['scheduled'].includes(target.status)) fail(404, 'NOT_FOUND', 'Scheduled match not found');
    if (target.scheduleLocked) fail(409, 'CONFLICT', 'Locked matches stay where they are');
    if (!input.categories.some(category => String(category._id) === String(target.categoryId))) {
      fail(409, 'CONFLICT', 'Only matches from locked draws can be scheduled');
    }
    const fixed = input.matches.filter(match => String(match._id) !== String(matchId) && match.scheduledAt);
    const placed = [
      ...fixed.map(match => ({ ...match, scheduleLocked: true })),
      { ...target, courtId: null, scheduledAt: null, scheduledEndAt: null, unscheduledReason: null },
    ];
    const plan = planSchedule({ ...input, matches: placed });
    const assignment = plan.assignments.find(match => String(match._id) === String(matchId));
    if (!assignment?.scheduledAt) {
      const blocked = (target.unscheduledReason && !target.scheduledAt)
        ? target.unscheduledReason
        : 'No free slot fits this match inside the court hours and breaks.';
      fail(409, 'NO_SLOT_AVAILABLE', blocked);
    }
    const court = input.courts.find(item => String(item.courtListingId ?? item._id) === String(assignment.courtId));
    // The planner holds feeders back but does not buffer fixed matches this one feeds: verify the move.
    const moved = { ...target, courtId: assignment.courtId, scheduledAt: assignment.scheduledAt, scheduledEndAt: assignment.scheduledEndAt };
    const check = await detectScheduleConflicts(models, tournament._id, [...fixed, moved], input.courts, tournament);
    if (check.some(conflict => String(conflict.matchId) === String(matchId) || String(conflict.otherMatchId) === String(matchId))) {
      fail(409, 'NO_SLOT_AVAILABLE', 'No free slot fits this match without breaking another placed match.');
    }
    return { assignment, court, target };
  }

  async function plannerInput(tournament, session = null, lockedOnly = false) {
    const tournamentId = tournament._id;
    const categories = await models.tournament_categories.find({ tournamentId, ...(lockedOnly ? { drawStatus: 'locked' } : {}) }).session(session).lean();
    const matches = await models.matches.find({ tournamentId, categoryId: { $in: categories.map(c => c._id) }, status: { $nin: ['bye','cancelled'] } }).session(session).lean();
    if (!lockedOnly) {
      const undrawn = categories.filter(c => !matches.some(m => String(m.categoryId) === String(c._id)) && c.drawStatus !== 'locked');
      if (undrawn.length) {
        const entries = await models.tournament_registrations.find({ categoryId:{ $in:undrawn.map(c => c._id) },status:'active' }).sort({_id:1}).session(session).lean();
        for (const c of undrawn) matches.push(...previewMatches(c,entries.filter(e => String(e.categoryId) === String(c._id))));
      }
    }
    const courts = await models.tournament_courts.find({ tournamentId, status: 'active' }).sort({ _id: 1 }).session(session).lean();
    const windows = courts.flatMap(c => c.windows);
    const external = windows.length ? await models.matches.find({
      tournamentId: { $ne: tournamentId }, status: { $in: ['scheduled','live'] },
      scheduledAt: { $lt: new Date(Math.max(...windows.map(w => +w.endAt)) + 86400000) },
      scheduledEndAt: { $gt: new Date(Math.min(...windows.map(w => +w.startAt)) - 86400000) },
    }).session(session).lean() : [];
    const players = await involvedPlayers(models, [...matches, ...external], session);
    const started = new Set(matches.filter(m => m.startedAt || m.scoreState || ['live','completed','walkover'].includes(m.status)).map(m => String(m.categoryId)));
    return { tournament, categories, matches, courts, players, external, started };
  }

  async function withRevision(user, tournamentId, expected, action, allowDraft = false) {
    await managerAccess(models, user, tournamentId);
    let result;
    const tournament = await connection.transaction(async session => {
      const current = await models.tournaments.findById(tournamentId).session(session).lean();
      if (!current) fail(404, 'NOT_FOUND', 'Tournament not found');
      if (!(allowDraft && current.status === 'draft') && !['open', 'closed', 'ongoing'].includes(current.status)) fail(409, 'CONFLICT', 'Tournament is not schedulable in its current status');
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
    fit: async (user, tournamentId, day, lockedOnly = false) => {
      const tournament = await managerAccess(models, user, tournamentId);
      const input = await plannerInput(tournament.toObject ? tournament.toObject() : tournament,null,lockedOnly);
      if (day?.categoryId) {
        input.categories = input.categories.map(c=>String(c._id)===day.categoryId ? {...c,stageFormats:day.stageFormats,legacyRoundFormats:[]} : c);
      } else if (day) {
        input.courts = changeDay(input.courts,day);
        if (day.date === followingDay(manilaDayKey(tournament.endsAt))) input.tournament = {...input.tournament,endsAt:manilaDateTime(day.date,day.endTime)};
      }
      return { ...fitOptions(input), pending:input.matches.filter(m=>!m.scheduledAt).map(m=>({id:m._id,round:m.round,number:m.matchNumber,reason:m.unscheduledReason ?? 'Awaiting placement.'})), courts:input.courts.map(c=>({id:c._id,name:c.name,listing:c.courtListingId ?? ''})),
        listings:await models.courts.find({status:{$in:['available','booked']}}).select('name').sort({name:1}).lean() };
    },

    configure: async (user, tournamentId, request) => {
      const { result } = await withRevision(user, tournamentId, request.scheduleRevision, async (session,tournament) => {
        const input = await plannerInput(tournament,session);
        const option = request.option && fitOptions(input).options.find(o => o.key === request.option);
        if (request.option && !option) fail(409, 'CONFLICT', 'This option no longer improves the fit');
        const change = option?.change ?? (request.link ? {link:request.link} : { day: request.day });
        if (change.day) {
          const day = change.day, last = manilaDayKey(tournament.endsAt);
          if (day.date < manilaDayKey(tournament.startsAt) || day.date > followingDay(last)) fail(422,'VALIDATION_ERROR','Choose a tournament date or its next day');
          const courts = changeDay(input.courts,day);
          const fixed = input.matches.filter(m => m.scheduledAt && (m.scheduleLocked || tournament.schedulePublishedAt || ['live','completed','walkover'].includes(m.status)));
          if (fixed.some(m => !courts.some(c => String(c.courtListingId ?? c._id) === String(m.courtId) && windowFor(c,m.scheduledAt,m.scheduledEndAt)))) fail(409,'CONFLICT','This change would displace a locked or published match');
          for (const c of courts) {
            if (String(c._id).startsWith('new-')) {
              await models.tournament_courts.create([{ tournamentId, name:c.name, status:'active',windows:c.windows,dayPlanned:true }],{session});
            } else {
              await models.tournament_courts.updateOne({ _id:c._id }, { $set:c.windows.length ? { windows:c.windows,dayPlanned:true } : { status:'cancelled',dayPlanned:true } },{session});
            }
          }
          if (tournament.schedulePublishedAt) await syncDayBlocks(models,tournament,await models.tournament_courts.find({tournamentId}).session(session).lean(),session);
          if (day.date > last) await models.tournaments.updateOne({_id:tournamentId},{ $set:{endsAt:manilaDateTime(day.date,day.endTime)} },{session});
        } else if (change.link) {
          const court = input.courts.find(c=>String(c._id)===change.link.courtId);
          if (!court) fail(404,'NOT_FOUND','Active tournament court not found');
          if (tournament.schedulePublishedAt || input.matches.some(m=>m.scheduledAt && String(m.courtId)===String(court.courtListingId ?? court._id))) fail(409,'CONFLICT','Set the booking link before scheduling this court');
          if (change.link.listingId) await lockCourtListings(models,[change.link.listingId],session);
          await models.tournament_courts.updateOne({_id:court._id},{$set:{courtListingId:change.link.listingId,dayPlanned:true}},{session});
        } else if (change.categoryId) {
          const reason = await scoringLockReason(models,tournament,change.categoryId,session);
          if (reason) fail(409,'SCORING_LOCKED',reason);
          assertStageFormatsForSport(tournament, change.formats);
          await models.tournament_categories.updateOne({_id:change.categoryId,tournamentId},{ $set:{stageFormats:change.formats},$unset:{legacyRoundFormats:''} },{session});
        } else {
          await models.tournaments.updateOne({_id:tournamentId},{ $set:{'scoringSettings.restRequired':false} },{session});
        }
        await models.admin_audit.create([{ actorId:user._id,targetId:tournament._id,targetType:'tournament',action:'schedule_configuration_changed',
          reason:option?.label ?? 'Day planner updated',before:JSON.stringify({revision:request.scheduleRevision}),after:JSON.stringify(change),createdAt:new Date() }],{session});
        return { scheduleRevision:tournament.scheduleRevision };
      }, true);
      return result;
    },

    getManager: async (user, tournamentId, query) => {
      const tournament = await managerAccess(models, user, tournamentId);
      const [courts, categories] = await Promise.all([
        models.tournament_courts.find({ tournamentId }).sort({ name: 1 }).lean(),
        models.tournament_categories.find({ tournamentId }).select('type gender ageGroup levelLabel drawStatus stageFormats legacyRoundFormats').lean(),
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
      // Timed matches first (by time), then unscheduled playable matches, then BYE/cancelled.
      // MongoDB sorts null scheduledAt first, which buried real matches under TBD cards.
      // Inside each band, confirmed matchups (both sides known) come before TBD placeholders.
      const rank = match => (match.scheduledAt && match.courtId ? 0
        : (match.status === 'bye' || match.status === 'cancelled' ? 2 : 1));
      const knownSides = match => (match.entryA ? 1 : 0) + (match.entryB ? 1 : 0);
      const timeOf = match => (match.scheduledAt ? +new Date(match.scheduledAt) : 0);
      const courtOrder = new Map(courts.map((court, index) => [String(court.courtListingId ?? court._id), index]));
      const courtRank = match => courtOrder.get(String(match.courtId)) ?? Number.MAX_SAFE_INTEGER;
      const ordered = [...matches].sort((left, right) =>
        rank(left) - rank(right) || knownSides(right) - knownSides(left) || timeOf(left) - timeOf(right) ||
        courtRank(left) - courtRank(right) ||
        String(left.stage ?? '').localeCompare(String(right.stage ?? '')) ||
        (left.roundNo ?? 0) - (right.roundNo ?? 0) || (left.position ?? 0) - (right.position ?? 0) ||
        String(left._id).localeCompare(String(right._id)));
      const visibleTotal = ordered.length;
      const visibleMatches = ordered.slice((query.page - 1) * query.limit, query.page * query.limit);
      const managerEntries = await entryPlayers(models, visibleMatches.flatMap(match => [match.entryA, match.entryB]).filter(Boolean));
      const managerUserIds = [...new Set([...managerEntries.values()].flatMap(entry => entry.playerIds.map(String)))];
      const [managerUsers, managerAssignments] = await Promise.all([
        models.users.find({ _id: { $in: managerUserIds } }).select('profile.firstName profile.lastName profile.middleInitial profile.suffix').lean(),
        models.umpire_assignments.find({
          tournamentId, status: { $in: ['invited', 'accepted', 'active'] },
          day: { $in: [...new Set(visibleMatches.filter(match => match.scheduledAt).map(match => manilaDayKey(match.scheduledAt)))] },
        }).select('playerId status day tournamentCourtId unlockedAt').lean(),
      ]);
      const managerNameById = new Map(managerUsers.map(item => [String(item._id), playerName(item.profile)]));
      const managerRosterById = new Map(managerUsers.map(item => [String(item._id), rosterName(item.profile)]));
      const managerCourtNameById = new Map(courts.map(court => [String(court.courtListingId ?? court._id), court]));
      const managerUmpireBySlot = new Map();
      for (const assignment of managerAssignments) {
        const owner = managerUsers.find(item => String(item._id) === String(assignment.playerId));
        managerUmpireBySlot.set(`${assignment.tournamentCourtId}:${assignment.day}`, owner ? playerName(owner.profile) : 'Umpire');
      }
      const managerCategoryById = new Map(categories.map(category => [String(category._id), category]));
      const page = query.page;
      const pagedConflicts = conflicts.slice((page - 1) * query.limit, page * query.limit);
      const unscheduled = matches
        .filter(match => match.status !== 'bye' && match.status !== 'cancelled' && (!match.scheduledAt || !match.courtId))
        .map(match => ({
          id: match._id, round: match.round, number: match.matchNumber,
          reason: match.unscheduledReason ?? 'Awaiting placement.',
        }));
      const categoryLabelOf = category => [
        { mens: "Men's", womens: "Women's", mixed: 'Mixed' }[category.gender],
        category.type === 'doubles' ? 'Doubles' : 'Singles', category.ageGroup, category.levelLabel,
      ].filter(Boolean).join(' · ');
      return {
        tournament: { _id: tournament._id, name: tournament.name, scheduleRevision: tournament.scheduleRevision ?? 0, schedulePublishedAt: tournament.schedulePublishedAt ?? null, scoringSettings: settingsFor(tournament) },
        matches: visibleMatches.map(match => {
          const court = managerCourtNameById.get(String(match.courtId));
          return {
            ...match,
            category: categoryLabelOf(managerCategoryById.get(String(match.categoryId)) ?? {}),
            gamesPerMatch: stageRules(managerCategoryById.get(String(match.categoryId)), tournament, match).gamesPerMatch,
            court: court?.name ?? 'Court',
            scores: match.score?.sets ?? [],
            group: match.groupKey ?? null,
            umpire: match.scheduledAt && court
              ? managerUmpireBySlot.get(`${court._id}:${manilaDayKey(match.scheduledAt)}`) ?? null
              : null,
            sides: [match.entryA, match.entryB].map((entryId, index) => {
              const entry = managerEntries.get(String(entryId));
              if (!entry) return { names: [index === 0 ? match.labelA ?? 'TBD' : match.labelB ?? 'TBD'], team: 'None' };
              return {
                names: entry.playerIds.map(id => managerNameById.get(String(id))).filter(Boolean),
                rosterNames: entry.playerIds.map(id => managerRosterById.get(String(id))).filter(Boolean),
                team: entry.teamName || 'None',
              };
            }),
          };
        }),
        courts, categories, conflicts: pagedConflicts,
        meta: { page, limit: query.limit, total: visibleTotal, conflictTotal: conflicts.length, unscheduledCount: unscheduled.length, unscheduled },
      };
    },

    saveSettings: async (user, tournamentId, scoringSettings) => {
      const tournament = await managerAccess(models, user, tournamentId);
      if (tournament.schedulePublishedAt) fail(409, 'CONFLICT', 'Published schedule settings cannot be changed');
      const updated = await models.tournaments.findOneAndUpdate(
        { _id: tournament._id, schedulePublishedAt: null },
        { $set: {
          'scoringSettings.restRequired': scoringSettings.restRequired,
          'scoringSettings.youreNextMinutes': scoringSettings.youreNextMinutes,
          'scoringSettings.umpireSettings': scoringSettings.umpireSettings,
        }, $unset: { 'scoringSettings.walkoverPointCredit': '' } },
        { new: true, runValidators: true },
      ).lean();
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

    generate: async (user, tournamentId, scheduleRevision, remaining = false) => {
      const { result, tournament } = await withRevision(user, tournamentId, scheduleRevision, async (session, nextTournament) => {
        if (nextTournament.schedulePublishedAt && !remaining) fail(409, 'CONFLICT', 'Use Schedule remaining for a published schedule');
        const input = await plannerInput(nextTournament, session, true);
        if (!input.categories.length) fail(409, 'CONFLICT', 'Lock at least one category draw before generating a schedule');
        const plan = planSchedule(input, remaining);
        const existing = new Map(input.matches.map(m => [String(m._id), m]));
        for (const m of plan.assignments) {
          const old = existing.get(String(m._id));
          if ((old.scheduleLocked && old.scheduledAt) || (old.scheduledAt && (remaining || ['live','completed','walkover'].includes(old.status)))) continue;
          const { courtId, scheduledAt, scheduledEndAt, unscheduledReason } = m;
          await models.matches.updateOne({ _id: m._id }, { $set: { courtId, scheduledAt, scheduledEndAt, unscheduledReason } }, { session });
          if (nextTournament.schedulePublishedAt && scheduledAt) await setMatchBlock(models, nextTournament, m, session);
        }
        return { count: plan.assignments.length - plan.shortMatches, unscheduled: plan.shortMatches };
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
        const category = await models.tournament_categories.findById(match.categoryId).session(session).lean();
        const scheduledEndAt = new Date(+scheduledAt + stageRules(category, nextTournament, match).slotMinutes * 60000);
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
            actionUrl: `/player/matches?tournament=${tournamentId}`,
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

    earliest: async (user, tournamentId, matchId) => {
      const tournament = await managerAccess(models, user, tournamentId);
      const { assignment, court } = await earliestPlacement(
        tournament.toObject ? tournament.toObject() : tournament, null, matchId);
      return {
        courtId: assignment.courtId, courtName: court?.name ?? 'Court',
        scheduledAt: assignment.scheduledAt, scheduledEndAt: assignment.scheduledEndAt,
        scheduleRevision: tournament.scheduleRevision ?? 0,
      };
    },

    moveToEarliest: async (user, tournamentId, matchId, scheduleRevision) => {
      const { result, tournament } = await withRevision(user, tournamentId, scheduleRevision, async (session, nextTournament) => {
        const { assignment } = await earliestPlacement(nextTournament, session, matchId);
        const target = await models.matches.findOne({ _id: matchId, tournamentId, status: 'scheduled' }).session(session).lean();
        if (!target || target.scheduleLocked) fail(409, 'CONFLICT', 'Choose an unlocked scheduled match');
        const previous = { courtId: target.courtId, scheduledAt: target.scheduledAt, scheduledEndAt: target.scheduledEndAt };
        const updated = await models.matches.findOneAndUpdate(
          { _id: target._id, tournamentId },
          {
            $set: {
              courtId: assignment.courtId, scheduledAt: assignment.scheduledAt, scheduledEndAt: assignment.scheduledEndAt,
              unscheduledReason: null,
            },
            ...(nextTournament.schedulePublishedAt ? { $push: { scheduleHistory: { ...previous, changedAt: new Date(), changedBy: user._id } } } : {}),
          },
          { new: true, runValidators: true, session },
        );
        if (nextTournament.schedulePublishedAt) await setMatchBlock(models, nextTournament, updated, session);
        if (nextTournament.schedulePublishedAt) {
          const entries = await entryPlayers(models, [updated.entryA, updated.entryB].filter(Boolean), session);
          await notifyEntries(models, [...entries.values()], nextTournament, {
            title: 'Schedule changed', message: `${updated.round} has a new time or court.`,
            actionUrl: `/player/matches?tournament=${tournamentId}`,
          }, session);
        }
        return { match: updated, previous };
      });
      await logSchedule(models, user, tournament, 'match_moved_earliest', result.previous, result.match);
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
        a.scheduledEndAt = new Date(+a.scheduledAt + (+second.scheduledEndAt - +second.scheduledAt));
        b.scheduledEndAt = new Date(+b.scheduledAt + (+first.scheduledEndAt - +first.scheduledAt));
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
              actionUrl: `/player/matches?tournament=${tournamentId}`,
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
          models.matches.find({ tournamentId, categoryId: { $in: lockedIds }, status: { $nin: ['bye', 'cancelled'] } }).session(session).lean(),
          models.tournament_courts.find({ tournamentId, status: 'active' }).session(session).lean(),
        ]);
        if (!matches.length) fail(409, 'CONFLICT', 'No played matches are ready to publish');
        if (!matches.some(match => match.scheduledAt && match.courtId)) fail(409, 'CONFLICT', 'Place at least one match before publishing');
        const unscheduled = matches.filter(match => !match.scheduledAt || !match.courtId);
        if (unscheduled.length) fail(409, 'UNSCHEDULED', `${unscheduled.length} matches still need a time`);
        const conflicts = await detectScheduleConflicts(models, tournamentId, matches, courts, nextTournament);
        if (conflicts.length) fail(409, 'SCHEDULE_CONFLICTS', `Resolve ${conflicts.length} schedule conflict(s) before publishing`);
        await syncDayBlocks(models,nextTournament,courts,session);
        for (const match of matches.filter(m => m.scheduledAt && m.courtId)) {
          await setMatchBlock(models, { ...nextTournament, schedulePublishedAt: new Date() }, match, session);
        }
        const [entries] = await Promise.all([
          models.tournament_registrations.find({ _id: { $in: matches.flatMap(match => [match.entryA, match.entryB]).filter(Boolean) } })
            .select('playerIds').session(session).lean(),
          models.tournaments.updateOne({ _id: tournamentId }, { $set: { schedulePublishedAt: new Date() } }, { session }),
        ]);
        await notifyEntries(models, entries, nextTournament, {
          title: 'Tournament schedule published', message: 'Your match times and courts are now available.',
          actionUrl: `/player/matches?tournament=${tournamentId}`,
        }, session);
        return {
          matchCount: matches.filter(m => m.scheduledAt).length, publishedAt: new Date(),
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
        await syncDayBlocks(models,nextTournament,[court],session);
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
          await models.matches.updateOne({ _id: match._id }, { $set: { courtId: null, scheduledAt: null, scheduledEndAt: null, scheduleLocked:false, unscheduledReason:'The assigned court was cancelled.' } }, { session });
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
          actionUrl: `/player/matches?tournament=${tournamentId}`,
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
        tournamentId, categoryId: { $in: categoryIds },
        status: query.status ?? { $in: ['scheduled', 'live', 'completed', 'walkover'] },
        scheduledAt: { $type: 'date' },
      };
      if (query.courtId) filter.courtId = query.courtId;
      if (query.date) {
        const start = manilaDateTime(query.date, '00:00');
        const end = new Date(+start + 86400000);
        filter.scheduledAt = { $gte: start, $lt: end };
      }
      const myEntryIds = (await models.tournament_registrations.find({ tournamentId, playerIds: user._id }).select('_id').lean())
        .map(entry => entry._id);
      if (query.mine) filter.registrationIds = { $in: myEntryIds };
      if (query.q) {
        const escape = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const terms = query.q.trim().split(/[\s,]+/).filter(Boolean).map(term => new RegExp(escape(term), 'i'));
        const users = await models.users.find({
          ...(terms.length ? { $and: terms.map(regex => ({ $or: [{ 'profile.firstName': regex }, { 'profile.lastName': regex }, { 'profile.suffix': regex }] })) } : { _id: { $in: [] } }),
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
      const matches = await models.matches.find(filter).sort({ scheduledAt: 1, courtId: 1, _id: 1 })
        .skip((query.page - 1) * query.limit).limit(query.limit).lean();
      const [total, courts, categories, entries] = await Promise.all([
        models.matches.countDocuments(filter),
        models.tournament_courts.find({ tournamentId }).select('_id courtListingId name windows').lean(),
        models.tournament_categories.find({ tournamentId }).select('type gender ageGroup levelLabel stageFormats legacyRoundFormats').lean(),
        entryPlayers(models, matches.flatMap(match => [match.entryA, match.entryB]).filter(Boolean)),
      ]);
      const unscheduledCount = 0;
      const userIds = [...new Set([...entries.values()].flatMap(entry => entry.playerIds.map(String)))];
      const users = await models.users.find({ _id: { $in: userIds } }).select('profile.firstName profile.lastName profile.middleInitial profile.suffix').lean();
      const nameById = new Map(users.map(item => [String(item._id), playerName(item.profile)]));
      const rosterNameById = new Map(users.map(item => [String(item._id), rosterName(item.profile)]));
      const courtNameById = new Map(courts.map(court => [String(court.courtListingId ?? court._id), court.name]));
      const courtIds = courts.map(court => ({
        id: court.courtListingId ?? court._id, name: court.name,
      }));
      const categoryById = new Map(categories.map(category => [String(category._id), category]));
      const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      const dayKeys = [...new Set(courts.flatMap(court => (court.windows ?? []).map(window => manilaDayKey(window.startAt))))].sort();
      const days = dayKeys.map((date, index) => {
        const parts = manilaParts(manilaDateTime(date, '00:00'));
        return { date, label: `Day ${index + 1} - ${MONTHS[Number(parts.month) - 1]} ${Number(parts.day)}` };
      });
      const sideEntries = match => [match.entryA, match.entryB].map(entryId => entries.get(String(entryId)));
      const mySideOf = match => {
        const index = sideEntries(match).findIndex(entry => entry?.playerIds.some(playerId => String(playerId) === String(user._id)));
        return index < 0 ? null : index;
      };
      return {
        tournament: { id: tournament._id, name: tournament.name, startsAt: tournament.startsAt ?? null, endsAt: tournament.endsAt ?? null },
        days, hasEntry: myEntryIds.length > 0, unscheduledCount,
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
          id: match._id, scheduledAt: match.scheduledAt, categoryId: match.categoryId,
          round: match.round, matchNumber: match.matchNumber, group: match.groupKey, status: match.status, outcomeType: match.outcomeType,
          scores: (match.score?.sets ?? []).map(({ a, b }) => ({ a, b })),
          gamesPerMatch: stageRules(categoryById.get(String(match.categoryId)), tournament, match).gamesPerMatch,
          mySide: mySideOf(match),
          winnerSide: match.winnerRegistrationId
            ? [match.entryA, match.entryB].findIndex(entry => String(entry) === String(match.winnerRegistrationId))
            : null,
          court: courtNameById.get(String(match.courtId)) ?? 'Court',
          sides: sideEntries(match).map((entry, index) => {
            if (!entry) return { names: [index === 0 ? match.labelA ?? 'TBD' : match.labelB ?? 'TBD'], team: 'None' };
            const names = entry.playerIds.map(id => nameById.get(String(id))).filter(Boolean);
            const rosterNames = entry.playerIds.map(id => rosterNameById.get(String(id))).filter(Boolean);
            return { names, rosterNames, team: entry.teamName || 'None' };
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
        status: { $in: ['scheduled', 'live', 'completed', 'walkover'] },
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
        models.tournaments.find({ _id: { $in: allMatches.map(match => match.tournamentId) } }).select('name scoringSettings').lean(),
        models.courts.find({}).select('name').lean(),
        models.tournament_courts.find({ tournamentId: { $in: allMatches.map(match => match.tournamentId) } }).select('_id courtListingId name').lean(),
      ]);
      const users = await models.users.find({ _id: { $in: playerIds } }).select('profile.firstName profile.lastName profile.middleInitial profile.suffix').lean();
      const entryById = new Map(entryRows.map(entry => [String(entry._id), entry]));
      const nameById = new Map(users.map(item => [String(item._id), playerName(item.profile)]));
      const tournamentById = new Map(tournaments.map(item => [String(item._id), item]));
      const courtNames = new Map(courts.map(item => [String(item._id), item.name]));
      for (const item of tournamentCourts) courtNames.set(String(item.courtListingId ?? item._id), item.name);
      const categories = await models.tournament_categories.find({_id:{$in:allMatches.map(m=>m.categoryId)}}).select('type gender ageGroup levelLabel stageFormats legacyRoundFormats').lean();
      const categoryById = new Map(categories.map(c => [String(c._id), c]));
      const categoryNames = new Map(categories.map(c=>[String(c._id),[c.levelLabel,c.ageGroup,
        {mens:"Men's",womens:"Women's",mixed:"Mixed"}[c.gender],c.type].filter(Boolean).join(' ')]));
      const rosterNames = new Map(users.map(user => [String(user._id), rosterName(user.profile)]));
      const myEntries = new Set(entryIds.map(String));
      const present = match => {
        const mySideIndex = [match.entryA, match.entryB].findIndex(entryId => myEntries.has(String(entryId)));
        const sides = [match.entryA, match.entryB].map(entryId => {
          const entry = entryById.get(String(entryId));
          return {
            names: (entry?.playerIds ?? []).map(playerId => nameById.get(String(playerId))).filter(Boolean),
            rosterNames:(entry?.playerIds ?? []).map(id=>rosterNames.get(String(id))).filter(Boolean),
            team: entry?.teamName || 'None',
          };
        });
        return {
          id:match._id, tournament: tournamentById.get(String(match.tournamentId))?.name ?? 'Tournament',
          scheduledAt: match.scheduledAt, court: courtNames.get(String(match.courtId)) ?? 'Court',
          sides, category:categoryNames.get(String(match.categoryId)), group:match.groupKey, round:match.round,
          matchNumber: match.matchNumber,
          gamesPerMatch: stageRules(categoryById.get(String(match.categoryId)), tournamentById.get(String(match.tournamentId)) ?? {}, match).gamesPerMatch,
          mySide: mySideIndex < 0 ? null : mySideIndex,
          scores:match.score?.sets ?? [], outcomeType:match.outcomeType,
          winnerSide:match.winnerRegistrationId ? [match.entryA,match.entryB].findIndex(id=>String(id)===String(match.winnerRegistrationId)) : null,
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
        actionUrl: `/player/matches?tournament=${match.tournamentId}`,
      })), { session, ordered: true });
      return true;
    });
    if (notified) sent += 1;
  }
  return { reminders: sent };
}
