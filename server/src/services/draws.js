import { normalizeTeamKey } from './teams.js';
import { entryDisplayParts } from './entries.js';
import { randomInt } from 'node:crypto';
import mongoose from 'mongoose';
import { fail, isAdmin } from '../utils/http.js';
import { tournamentAccess } from '../middleware/authorization.js';
import { recordActivity } from './activity.js';
import { registrationWindow } from './entries.js';
import { releaseTournamentCourtBlocks } from './scheduling.js';
import { qualifierLabel } from './results.js';
import { defendingChampionKey } from './editions.js';
import { championKey } from './standings.js';
import { doubleEliminationDocs } from './double-elimination.js';
import {
  buildSeededSlots, distributeGroups, nextPowerOfTwo, qualifierSlots, roundName, roundRobinMatches,
} from './bracket.js';

const ACTIVE = 'active';
const pendingPaymentStatuses = ['approved', 'payment_submitted'];
const idString = value => value == null ? null : String(value);
const actorIsManager = async (models, user, tournamentId) => {
  if (isAdmin(user)) return;
  await tournamentAccess(models, user, tournamentId);
};
const revisionFilter = revision => revision === 0
  ? { $or: [{ drawRevision: 0 }, { drawRevision: { $exists: false } }] }
  : { drawRevision: revision };
const compareAndSwapFilter = (category, revision) => ({
  _id: category._id,
  ...revisionFilter(revision),
  drawStatus: { $ne: 'locked' },
});
const record = (models, user, category, action, before, after) => recordActivity(models, {
  actorId: user._id, targetId: category._id, targetType: 'tournament_category', action,
  before: JSON.stringify(before), after: JSON.stringify(after),
});

function shuffled(values, randomInteger = randomInt) {
  const result = [...values];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = randomInteger(i + 1);
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

function sideLabel(entry) {
  if (!entry) return 'TBD';
  return `${entry.name}${entry.team !== 'None' ? ` · ${entry.team}` : ''}`;
}

/** Group-stage qualifier placeholder fields, e.g. "Bracket A - Top 1" feeding a knockout side. */
function sourceFields(entry, side) {
  if (!entry || entry._id || !entry.groupKey || !entry.qualifierRank) return {};
  return { [`sourceGroup${side}`]: entry.groupKey, [`sourceRank${side}`]: entry.qualifierRank };
}


function matchDoc({ tournamentId, categoryId, stage, groupKey, roundNo, position, round, matchNumber, entryA = null, entryB = null, drawRevision, nextMatchId = null, nextSlot = null }) {
  const isBye = stage === 'knockout' && Boolean(entryA) !== Boolean(entryB);
  return {
    _id: new mongoose.Types.ObjectId(),
    tournamentId, categoryId, stage, ...(groupKey ? { groupKey } : {}), roundNo, position, round, matchNumber,
    ...sourceFields(entryA, 'A'), ...sourceFields(entryB, 'B'),
    entryA: entryA?._id ?? null, entryB: entryB?._id ?? null,
    labelA: sideLabel(entryA), labelB: sideLabel(entryB), nextMatchId, nextSlot, drawRevision,
    registrationIds: [entryA?._id, entryB?._id].filter(Boolean),
    status: isBye ? 'bye' : 'scheduled', createdAt: new Date(),
  };
}

function knockoutDocs({ tournamentId, categoryId, entries = [], slots: suppliedSlots, drawRevision }) {
  const slots = suppliedSlots ?? buildSeededSlots(entries);
  const size = slots.length;
  const rounds = [];
  for (let roundNo = 1, roundSize = size; roundSize >= 2; roundNo += 1, roundSize /= 2) {
    rounds.push({ roundNo, roundSize, name: roundName(roundSize), matches: [] });
  }
  rounds.forEach((round, roundIndex) => {
    const count = round.roundSize / 2;
    for (let position = 0; position < count; position += 1) {
      const entryA = roundIndex === 0 ? slots[position * 2] : null;
      const entryB = roundIndex === 0 ? slots[position * 2 + 1] : null;
      const doc = matchDoc({
        tournamentId, categoryId, stage: 'knockout', roundNo: round.roundNo, position: position + 1,
        round: round.name, matchNumber: `${round.roundNo}-${position + 1}`,
        entryA, entryB, drawRevision,
      });
      round.matches.push(doc);
    }
    if (roundIndex > 0) {
      const previous = rounds[roundIndex - 1].matches;
      previous.forEach((match, index) => {
        const priorPosition = index;
        const destination = round.matches[Math.floor(priorPosition / 2)];
        match.nextMatchId = destination._id;
        match.nextSlot = priorPosition % 2 === 0 ? 'A' : 'B';
        if (match.status === 'bye') {
          const winner = match.entryA ?? match.entryB;
          const slot = priorPosition % 2 === 0 ? 'entryA' : 'entryB';
          const labelSlot = slot === 'entryA' ? 'labelA' : 'labelB';
          const source = match.sourceGroupA ? 'A' : match.sourceGroupB ? 'B' : null;
          if (source) {
            const destinationSide = slot === 'entryA' ? 'A' : 'B';
            destination[`sourceGroup${destinationSide}`] = match[`sourceGroup${source}`];
            destination[`sourceRank${destinationSide}`] = match[`sourceRank${source}`];
          }
          if (winner) {
            destination[slot] = winner;
            const entry = entries.find(item => idString(item._id) === idString(winner));
            destination[labelSlot] = sideLabel(entry);
          } else {
            destination[labelSlot] = match.labelA !== 'TBD' ? match.labelA : match.labelB;
          }
          destination.registrationIds = [destination.entryA, destination.entryB].filter(Boolean);
        }
      });
    }
  });
  const flat = rounds.flatMap(round => round.matches);
  let gameNumber = 0;
  for (const match of flat) if (match.status !== 'bye') match.gameNumber = ++gameNumber;
  for (let roundIndex = 1; roundIndex < rounds.length; roundIndex += 1) {
    const previous = rounds[roundIndex - 1].matches;
    rounds[roundIndex].matches.forEach((destination, index) => {
      for (const side of ['A', 'B']) {
        if (destination[`entry${side}`] || destination[`label${side}`] !== 'TBD') continue;
        const source = previous[index * 2 + (side === 'A' ? 0 : 1)];
        if (source) destination[`label${side}`] = `Winner of G${source.gameNumber ?? '?'}`;
      }
    });
  }
  return flat;
}

// Double elimination grows the single-elimination winners bracket into winners, losers and grand final.
const eliminationDocs = (category, winners) => category.format !== 'double_elimination' || winners.length < 3 ? winners
  : doubleEliminationDocs(winners, matchDoc, { tournamentId: winners[0].tournamentId, categoryId: winners[0].categoryId, drawRevision: winners[0].drawRevision });

function groupMatchDocs({ tournamentId, categoryId, groups, drawRevision }) {
  return groups.flatMap((group, groupIndex) => {
    const groupKey = String.fromCharCode(65 + groupIndex);
    return roundRobinMatches(group).flatMap(round => round.map(pair => matchDoc({
      tournamentId, categoryId, stage: 'group', groupKey, roundNo: pair.roundNo, position: pair.position,
      round: `Bracket ${groupKey} · Round ${pair.roundNo}`,
      matchNumber: `${groupKey}-${pair.roundNo}-${pair.position}`,
      entryA: pair.entryA, entryB: pair.entryB, drawRevision,
    })));
  });
}

function groupCountFor(category, count) {
  const groupCount = category.numGroups ?? (category.groupSize ? Math.ceil(count / category.groupSize) : null);
  if (!groupCount) fail(422, 'VALIDATION_ERROR', 'Set number of brackets or bracket size before generating this draw');
  if (!Number.isInteger(groupCount) || groupCount < 1 || groupCount > count) {
    fail(422, 'VALIDATION_ERROR', 'Bracket count must be between 1 and active entry count');
  }
  const smallest = Math.floor(count / groupCount);
  const largest = Math.ceil(count / groupCount);
  if (smallest < 2) fail(422, 'VALIDATION_ERROR', 'Every bracket needs at least 2 active entries');
  if (category.groupSize && largest > category.groupSize) {
    fail(422, 'VALIDATION_ERROR', 'Bracket count and bracket size cannot fit all active entries');
  }
  if ((category.qualifyPerGroup ?? 1) > smallest) {
    fail(422, 'VALIDATION_ERROR', 'Qualifiers per bracket cannot exceed the smallest bracket size');
  }
  return groupCount;
}

/** Estimate the draw from current paid entries without saving or randomizing a draw. */
export function previewMatches(category, registrations) {
  const entries = registrations.map(e => ({ ...e, id:String(e._id), name:String(e._id), team:e.teamName ?? 'None', teamKey: e.teamKey ?? normalizeTeamKey(e.teamName ?? '') }));
  if (entries.length < 2) return [];
  const args = { tournamentId:category.tournamentId,categoryId:category._id,drawRevision:0 };
  if (['single_elimination', 'double_elimination'].includes(category.format)) return eliminationDocs(category, knockoutDocs({...args,slots:buildSeededSlots(entries, () => 0.5)}));
  const count = category.format === 'round_robin' ? 1 : Math.min(entries.length,category.numGroups ?? Math.ceil(entries.length/(category.groupSize || entries.length)));
  const groups = distributeGroups(entries,count);
  const matches = groupMatchDocs({...args,groups});
  if (category.format === 'group_then_knockout') {
    const slots = qualifierSlots(groups,category.qualifyPerGroup ?? 1).map(e => e && ({...e,_id:null}));
    matches.push(...knockoutDocs({...args,slots}));
  }
  return matches;
}

async function loadEntries(models, categoryId, session) {
  const query = models.tournament_registrations.find({ categoryId, status: ACTIVE })
    .sort({ seed: 1, createdAt: 1, _id: 1 });
  if (session) query.session(session);
  const registrations = await query.lean();
  const playerIds = [...new Set(registrations.flatMap(entry => entry.playerIds.map(String)))];
  const usersQuery = models.users.find({ _id: { $in: playerIds } }).select('_id profile.firstName profile.lastName profile.suffix profile.team profile.teamKey profile.address.cityName');
  if (session) usersQuery.session(session);
  const users = await usersQuery.lean();
  const usersById = new Map(users.map(user => [String(user._id), user]));
  return registrations.map(entry => {
    const players = entry.playerIds.map(playerId => usersById.get(String(playerId))).filter(Boolean);
    const display = entryDisplayParts(entry, usersById);
    const first = players[0]?.profile ?? {};
    return {
      _id: entry._id,
      id: String(entry._id),
      seed: entry.seed ?? null,
      playerIds: entry.playerIds.map(String),
      name: display.name,
      team: display.team,
      hasGuests: display.hasGuests,
      teamKey: entry.teamKey ?? first.teamKey ?? normalizeTeamKey(display.team),
      city: display.hasGuests
        ? String(entry.guests?.[0]?.cityName ?? '').trim()
        : String(first.address?.cityName ?? '').trim(),
      groupKey: null,
    };
  });
}

async function getCategoryContext(models, user, tournamentId, categoryId) {
  await actorIsManager(models, user, tournamentId);
  const category = await models.tournament_categories.findOne({ _id: categoryId, tournamentId }).lean();
  if (!category) fail(404, 'NOT_FOUND', 'Category not found');
  const tournament = await models.tournaments.findById(tournamentId).lean();
  if (!['open', 'closed', 'ongoing'].includes(tournament.status)) {
    fail(409, 'CONFLICT', 'Draws are available only for open, closed, or ongoing tournaments');
  }
  return { category, tournament };
}

export function createDrawsService(models, connection, { randomInteger = randomInt } = {}) {
  return {
    getManagerDraw: async (user, tournamentId, categoryId) => {
      const { category, tournament } = await getCategoryContext(models, user, tournamentId, categoryId);
      const [entries, matches, paymentWarnings] = await Promise.all([
        loadEntries(models, categoryId),
        models.matches.find({ categoryId }).sort({ stage: 1, groupKey: 1, roundNo: 1, position: 1 }).lean(),
        models.tournament_registrations.countDocuments({ categoryId, status: { $in: pendingPaymentStatuses } }),
      ]);
      const inDraw = new Set(matches.flatMap(match => [idString(match.entryA), idString(match.entryB)]).filter(Boolean));
      const activeIds = new Set(entries.map(entry => entry.id));
      const late = matches.length ? entries.filter(entry => !inDraw.has(entry.id)) : [];
      const lateCodes = late.length
        ? await models.tournament_registrations.find({ _id: { $in: late.map(entry => entry._id) } }).select('entryCode').lean()
        : [];
      return {
        category, drawStatus: category.drawStatus ?? null, drawRevision: category.drawRevision ?? 0,
        entries: entries.map(({ _id, ...entry }) => ({ ...entry, inDraw: inDraw.has(entry.id) })),
        matches, lateEntries: late.length,
        lateEntryList: late.map(entry => ({
          id: entry.id, name: entry.name, team: entry.team,
          entryCode: lateCodes.find(item => String(item._id) === entry.id)?.entryCode ?? '',
        })),
        // Entries that withdrew while the draw was still a draft: regenerate to release their places.
        withdrawnInDraft: category.drawStatus === 'locked' ? 0 : [...inDraw].filter(entryId => !activeIds.has(entryId)).length,
        scoredMatches: matches.filter(match => (match.score?.sets ?? []).length || ['live', 'completed', 'walkover'].includes(match.status)).length,
        paymentWarnings, registrationOpen: !registrationWindow(tournament),
      };
    },

    generate: async (user, tournamentId, categoryId, { drawRevision, regenerate = false, confirm = false } = {}) => {
      const { category, tournament } = await getCategoryContext(models, user, tournamentId, categoryId);
      if (category.drawStatus === 'locked') fail(409, 'CONFLICT', 'Locked draws cannot be regenerated');
      const revision = category.drawRevision ?? 0;
      if (drawRevision !== revision) fail(409, 'CONFLICT', 'Draw changed; reload and retry');
      const existing = await models.matches.countDocuments({ categoryId });
      if (existing && (!regenerate || !confirm)) fail(409, 'CONFIRMATION_REQUIRED', 'Regenerating replaces the current draft draw');
      if (!existing && regenerate) fail(409, 'CONFLICT', 'No existing draw to regenerate');
      const entries = await loadEntries(models, categoryId);
      if (entries.length < 2) fail(422, 'VALIDATION_ERROR', 'At least 2 active entries are required');
      // Defending champion of the linked previous edition takes seed 1 when that seed is free.
      const championEntryKey = await defendingChampionKey(models, tournament, category);
      const defending = championEntryKey ? entries.find(entry => championKey(entry.playerIds) === championEntryKey) : null;
      let defendingSeeded = null;
      if (defending && defending.seed == null && !entries.some(entry => entry.seed === 1)) {
        defending.seed = 1;
        defendingSeeded = defending;
      }
      const seeds = entries.filter(entry => entry.seed != null).map(entry => entry.seed);
      if (new Set(seeds).size !== seeds.length || seeds.some(seed => !Number.isInteger(seed) || seed < 1 || seed > entries.length)) {
        fail(422, 'VALIDATION_ERROR', 'Seeds must be unique numbers from 1 to active entry count');
      }
      let groups = null;
      if (category.format === 'double_elimination' && entries.length < 3) fail(422, 'VALIDATION_ERROR', 'Double elimination needs at least 3 active entries');
      if (!['single_elimination', 'double_elimination'].includes(category.format)) {
        const groupCount = category.format === 'round_robin' ? 1 : groupCountFor(category, entries.length);
        const randomized = shuffled(entries.filter(entry => entry.seed == null), randomInteger);
        let randomIndex = 0;
        const ordered = entries.map(entry => entry.seed == null ? randomized[randomIndex++] : entry);
        groups = distributeGroups(ordered, groupCount, { citySeparation: Boolean(category.citySeparation) });
        groups.forEach((group, index) => group.forEach(entry => { entry.groupKey = String.fromCharCode(65 + index); }));
      }
      const openWarning = !registrationWindow(tournament);
      const warnings = [];
      if (openWarning) warnings.push('Registration window is still open');
      const paymentWarnings = await models.tournament_registrations.countDocuments({
        categoryId, status: { $in: pendingPaymentStatuses },
      });
      if (paymentWarnings) warnings.push(`${paymentWarnings} approved or payment-submitted entries remain`);
      if (category.format === 'group_then_knockout' && category.knockoutStartAt) {
        const qualifierCount = groups.reduce((sum, group) => sum + Math.min(category.qualifyPerGroup ?? 1, group.length), 0);
        const expected = nextPowerOfTwo(Math.max(2, qualifierCount));
        const desired = { round_of_16: 16, quarterfinals: 8, semis: 4, final: 2 }[category.knockoutStartAt];
        const byes = expected - qualifierCount;
        if (expected !== desired || byes > 0) {
          warnings.push(`Knockout produces ${roundName(expected)} with ${byes} bye${byes === 1 ? '' : 's'}`);
        }
      }
      const nextRevision = revision + 1;
      const groupQualifiers = category.format === 'group_then_knockout'
        ? qualifierSlots(groups, category.qualifyPerGroup ?? 1).map(entry => entry && ({
          ...entry, _id: null, id: null, name: qualifierLabel(entry.groupKey, entry.qualifierRank), team: 'None',
        }))
        : null;
      const docs = ['single_elimination', 'double_elimination'].includes(category.format)
        ? eliminationDocs(category, knockoutDocs({ tournamentId, categoryId, entries, drawRevision: nextRevision }))
        : [
          ...groupMatchDocs({ tournamentId, categoryId, groups, drawRevision: nextRevision }),
          ...(category.format === 'group_then_knockout'
            ? knockoutDocs({ tournamentId, categoryId, slots: groupQualifiers, drawRevision: nextRevision })
            : []),
        ];
      const before = { drawRevision: revision, matchCount: existing, drawStatus: category.drawStatus ?? null };
      await connection.transaction(async session => {
        const updated = await models.tournament_categories.updateOne(
          compareAndSwapFilter(category, revision),
          { $set: { drawStatus: 'draft', drawRevision: nextRevision, drawGeneratedAt: new Date(), drawLockedAt: null, drawLockedBy: null }, $unset: { results: 1 } },
          { session },
        );
        if (!updated.modifiedCount) fail(409, 'CONFLICT', 'Draw changed; reload and retry');
        await models.matches.deleteMany({ categoryId }, { session });
        if (docs.length) await models.matches.insertMany(docs, { session });
        if (defendingSeeded) {
          await models.tournament_registrations.updateOne({ _id: defendingSeeded._id, status: ACTIVE }, { $set: { seed: 1 } }, { session });
        }
      });
      record(models, user, category, regenerate ? 'draw_regenerated' : 'draw_generated', before, {
        drawRevision: nextRevision, matchCount: docs.length, entryCount: entries.length,
      });
      if (defendingSeeded) {
        warnings.push(`Defending champion ${defendingSeeded.name} is seed 1`);
        record(models, user, category, 'draw_defending_champion_seeded', { entryId: defendingSeeded.id, seed: null }, { entryId: defendingSeeded.id, seed: 1 });
      }
      return { drawRevision: nextRevision, warnings, defendingChampion: defending ? { id: defending.id, name: defending.name } : null };
    },

    lock: async (user, tournamentId, categoryId, { drawRevision, confirm = false } = {}) => {
      const { category, tournament } = await getCategoryContext(models, user, tournamentId, categoryId);
      const revision = category.drawRevision ?? 0;
      if (drawRevision !== revision) fail(409, 'CONFLICT', 'Draw changed; reload and retry');
      if (category.drawStatus === 'locked') fail(409, 'CONFLICT', 'Draw is already locked');
      const matchCount = await models.matches.countDocuments({ categoryId });
      if (!matchCount) fail(409, 'CONFLICT', 'Generate a draw before locking');
      const [paymentWarnings] = await Promise.all([
        models.tournament_registrations.countDocuments({ categoryId, status: { $in: pendingPaymentStatuses } }),
      ]);
      const registrationOpen = !registrationWindow(tournament);
      if ((registrationOpen || paymentWarnings) && !confirm) {
        fail(409, 'CONFIRMATION_REQUIRED', `Confirm lock: registrationOpen=${registrationOpen}, pendingPayments=${paymentWarnings}`);
      }
      const now = new Date();
      const updated = await models.tournament_categories.updateOne(
        { _id: categoryId, ...revisionFilter(revision), drawStatus: { $ne: 'locked' } },
        { $set: { drawStatus: 'locked', drawLockedAt: now, drawLockedBy: user._id } },
      );
      if (!updated.modifiedCount) fail(409, 'CONFLICT', 'Draw changed; reload and retry');
      record(models, user, category, 'draw_locked', { drawStatus: category.drawStatus ?? null }, { drawStatus: 'locked', drawLockedAt: now });
      return { drawStatus: 'locked', drawLockedAt: now };
    },

    reset: async (user, tournamentId, categoryId, { drawRevision, confirm = false } = {}) => {
      const { category } = await getCategoryContext(models, user, tournamentId, categoryId);
      const revision = category.drawRevision ?? 0;
      if (drawRevision !== revision) fail(409, 'CONFLICT', 'Draw changed; reload and retry');
      const matches = await models.matches.find({ categoryId }).select('score scheduledAt status').lean();
      const risky = matches.some(match => match.score || match.scheduledAt || ['live', 'completed', 'walkover'].includes(match.status));
      if (risky && !confirm) fail(409, 'CONFIRMATION_REQUIRED', 'Reset removes scheduled or started match data');
      const nextRevision = revision + 1;
      const resetSchedule = await connection.transaction(async session => {
        const updated = await models.tournament_categories.updateOne(
          { _id: categoryId, ...revisionFilter(revision), drawStatus: category.drawStatus ?? null },
          { $set: { drawStatus: null, drawRevision: nextRevision, drawGeneratedAt: null, drawLockedAt: null, drawLockedBy: null }, $unset: { results: 1 } },
          { session },
        );
        if (!updated.modifiedCount) fail(409, 'CONFLICT', 'Draw changed; reload and retry');
        const tournament = await models.tournaments.findById(tournamentId).session(session).lean();
        if (tournament?.schedulePublishedAt) {
          const releasedBlocks = await releaseTournamentCourtBlocks(models, tournamentId, session);
          const schedule = await models.tournaments.updateOne(
            { _id: tournamentId, schedulePublishedAt: { $type: 'date' } },
            { $set: { schedulePublishedAt: null }, $inc: { scheduleRevision: 1 } },
            { session },
          );
          if (!schedule.modifiedCount) fail(409, 'CONFLICT', 'Schedule changed; reload and retry');
          const entries = await models.tournament_registrations.find({ tournamentId }).select('playerIds').session(session).lean();
          const userIds = [...new Set(entries.flatMap(entry => entry.playerIds).map(String))];
          if (userIds.length) await models.notifications.create(userIds.map(userId => ({
            userId, type: 'schedule_change', channel: 'in_app',
            title: 'Tournament schedule unpublished',
            message: 'A draw reset invalidated the published schedule. The organizer must generate and publish a new schedule.',
            related: { tournamentId },
            actionUrl: `/player/tournaments/${tournamentId}`,
          })), { session, ordered: true });
          await models.matches.deleteMany({ categoryId }, { session });
          return { unpublished: true, releasedBlocks };
        }
        await models.matches.deleteMany({ categoryId }, { session });
        return { unpublished: false, releasedBlocks: 0 };
      });
      record(models, user, category, 'draw_reset', { drawStatus: category.drawStatus ?? null, matchCount: matches.length }, { drawStatus: null, drawRevision: nextRevision });
      if (resetSchedule.unpublished) recordActivity(models, {
        actorId: user._id, targetId: tournamentId, targetType: 'tournament',
        action: 'schedule_unpublished_by_draw_reset',
        before: JSON.stringify({ releasedBlocks: resetSchedule.releasedBlocks }),
        after: JSON.stringify({ categoryId, schedulePublishedAt: null }),
      });
      return { drawStatus: null, drawRevision: nextRevision };
    },

    move: async (user, tournamentId, categoryId, { drawRevision, entryA, entryB } = {}) => {
      const { category } = await getCategoryContext(models, user, tournamentId, categoryId);
      if (category.drawStatus === 'locked') fail(409, 'CONFLICT', 'Locked draws cannot be moved');
      const revision = category.drawRevision ?? 0;
      if (drawRevision !== revision) fail(409, 'CONFLICT', 'Draw changed; reload and retry');
      const [first, second] = await Promise.all([
        models.tournament_registrations.findOne({ _id: entryA, categoryId, status: ACTIVE }).lean(),
        models.tournament_registrations.findOne({ _id: entryB, categoryId, status: ACTIVE }).lean(),
      ]);
      if (!first || !second || String(first._id) === String(second._id)) fail(422, 'VALIDATION_ERROR', 'Choose two different active entries');
      const matchesBefore = await models.matches.find({ categoryId }).select('entryA entryB').lean();
      const present = new Set(matchesBefore.flatMap(match => [idString(match.entryA), idString(match.entryB)]).filter(Boolean));
      if (!present.has(String(first._id)) || !present.has(String(second._id))) {
        fail(409, 'CONFLICT', 'Both entries must already be in the current draw');
      }
      const entryLabels = new Map((await loadEntries(models, categoryId)).map(entry => [String(entry._id), sideLabel(entry)]));
      const nextRevision = revision + 1;
      await connection.transaction(async session => {
        const updated = await models.tournament_categories.updateOne(
          compareAndSwapFilter(category, revision),
          { $set: { drawRevision: nextRevision } }, { session },
        );
        if (!updated.modifiedCount) fail(409, 'CONFLICT', 'Draw changed; reload and retry');
        const matches = await models.matches.find({ categoryId }).session(session);
        for (const match of matches) {
          let changed = false;
          for (const side of ['A', 'B']) {
            const key = `entry${side}`;
            if (String(match[key]) === String(first._id) || String(match[key]) === String(second._id)) {
              match[key] = String(match[key]) === String(first._id) ? second._id : first._id;
              match[`label${side}`] = entryLabels.get(String(match[key])) ?? 'TBD';
              changed = true;
            }
          }
          if (changed) {
            match.registrationIds = [match.entryA, match.entryB].filter(Boolean);
            match.drawRevision = nextRevision;
            await match.save({ session });
          } else {
            match.drawRevision = nextRevision;
            await match.save({ session });
          }
        }
      });
      record(models, user, category, 'draw_entries_moved', { entryA, entryB }, { entryA: entryB, entryB: entryA, drawRevision: nextRevision });
      return { drawRevision: nextRevision };
    },

    setSeed: async (user, tournamentId, categoryId, { drawRevision, entryId, seed } = {}) => {
      const { category } = await getCategoryContext(models, user, tournamentId, categoryId);
      if (category.drawStatus === 'locked') fail(409, 'CONFLICT', 'Locked draws cannot be seeded');
      const revision = category.drawRevision ?? 0;
      if (drawRevision !== revision) fail(409, 'CONFLICT', 'Draw changed; reload and retry');
      const entry = await models.tournament_registrations.findOne({ _id: entryId, categoryId, status: ACTIVE }).lean();
      if (!entry) fail(404, 'NOT_FOUND', 'Active entry not found');
      const activeCount = await models.tournament_registrations.countDocuments({ categoryId, status: ACTIVE });
      if (seed != null && (!Number.isInteger(seed) || seed < 1 || seed > activeCount)) {
        fail(422, 'VALIDATION_ERROR', `Seed must be between 1 and ${activeCount}`);
      }
      if (seed != null && await models.tournament_registrations.exists({
        categoryId, status: ACTIVE, _id: { $ne: entryId }, seed,
      })) fail(409, 'CONFLICT', 'Seed already assigned');
      const nextRevision = revision + 1;
      await connection.transaction(async session => {
        const updated = await models.tournament_categories.updateOne(
          compareAndSwapFilter(category, revision),
          { $set: { drawRevision: nextRevision } }, { session },
        );
        if (!updated.modifiedCount) fail(409, 'CONFLICT', 'Draw changed; reload and retry');
        await models.tournament_registrations.updateOne(
          { _id: entryId, categoryId, status: ACTIVE },
          seed == null ? { $unset: { seed: 1 } } : { $set: { seed } },
          { session },
        );
      });
      record(models, user, category, 'draw_seed_changed', { entryId, seed: entry.seed ?? null }, { entryId, seed: seed ?? null, drawRevision: nextRevision });
      return { drawRevision: nextRevision, seed: seed ?? null, regenerateRequired: Boolean(await models.matches.exists({ categoryId })) };
    },

    getPlayerDraw: async (user, tournamentId, categoryId) => {
      const tournament = await models.tournaments.findOne({ _id: tournamentId, status: { $in: ['open', 'closed', 'ongoing', 'completed'] } }).lean();
      if (!tournament) fail(404, 'NOT_FOUND', 'Tournament not found');
      const category = await models.tournament_categories.findOne({ _id: categoryId, tournamentId, drawStatus: 'locked' })
        .select('type gender ageGroup levelLabel format').lean();
      if (!category) fail(404, 'NOT_FOUND', 'Locked draw not found');
      const matches = await models.matches.find({ categoryId })
        .select('stage groupKey roundNo position round matchNumber gameNumber labelA labelB status')
        .sort({ stage: 1, groupKey: 1, roundNo: 1, position: 1 }).lean();
      return { tournamentName: tournament.name, category, matches };
    },
  };
}
