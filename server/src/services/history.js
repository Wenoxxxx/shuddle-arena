import { playerName } from '../../../shared/player-name.mjs';
// Tournament history and player records. Public results only: names, team, scores,
// placements. Never IDs of entries, contact details, documents, payments or codes.

import mongoose from 'mongoose';
import { fail, sameId } from '../utils/http.js';
import { categoryLabel } from './results.js';
import { hasResult } from './standings.js';

const displayName = user => playerName(user?.profile) || 'Player';
const escape = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const PLACE_LABELS = { 1: 'Champion', 2: 'Runner-up', 3: 'Third place' };
const RECORD_STATUSES = ['active', 'withdrawn', 'disqualified', 'cancelled'];

async function namesFor(models, entries) {
  const users = await models.users.find({ _id: { $in: entries.flatMap(entry => entry.playerIds) } })
    .select('profile.firstName profile.lastName profile.suffix profile.team').lean();
  const byId = new Map(users.map(user => [String(user._id), user]));
  return new Map(entries.map(entry => {
    const players = entry.playerIds.map(playerId => byId.get(String(playerId))).filter(Boolean);
    return [String(entry._id), {
      name: players.map(displayName).join(' / ') || 'Player',
      team: String(entry.teamName ?? players[0]?.profile?.team ?? '').trim() || 'None',
      players: entry.playerIds.map(playerId => ({ id: String(playerId), name: displayName(byId.get(String(playerId))) })),
    }];
  }));
}

function matchOutcome(match, entryId) {
  if (!hasResult(match)) return null;
  if (match.outcomeType === 'DOUBLE_DEFAULT') return 'L';
  return sameId(match.winnerRegistrationId, entryId) ? 'W' : 'L';
}

export function createHistoryService(models) {
  async function completedTournament(tournamentId) {
    const tournament = await models.tournaments.findOne({ _id: tournamentId, status: 'completed' })
      .select('name venue startsAt endsAt completedAt seriesId editionNumber previousEditionId').lean();
    if (!tournament) fail(404, 'NOT_FOUND', 'Completed tournament not found');
    return tournament;
  }

  return {
    list: async (_user, query) => {
      const filter = { status: 'completed' };
      if (query.q) filter.$or = [{ name: new RegExp(escape(query.q), 'i') }, { venue: new RegExp(escape(query.q), 'i') }];
      if (query.year) {
        filter.endsAt = { $gte: new Date(`${query.year}-01-01T00:00:00+08:00`), $lt: new Date(`${query.year + 1}-01-01T00:00:00+08:00`) };
      }
      const [rows, total] = await Promise.all([
        models.tournaments.find(filter).sort({ endsAt: -1, _id: -1 }).skip((query.page - 1) * query.limit).limit(query.limit)
          .select('name venue startsAt endsAt seriesId editionNumber').lean(),
        models.tournaments.countDocuments(filter),
      ]);
      const seriesIds = [...new Set(rows.map(row => String(row.seriesId ?? row._id)))];
      const [firstEditions, categories] = await Promise.all([
        models.tournaments.find({ _id: { $in: seriesIds } }).select('name').lean(),
        models.tournament_categories.find({ tournamentId: { $in: rows.map(row => row._id) } })
          .select('tournamentId type gender ageGroup levelLabel results.championName results.championTeam').lean(),
      ]);
      return {
        data: rows.map(row => {
          const seriesId = String(row.seriesId ?? row._id);
          return {
            id: String(row._id), name: row.name, venue: row.venue ?? '', startsAt: row.startsAt ?? null, endsAt: row.endsAt ?? null,
            series: { id: seriesId, name: firstEditions.find(item => String(item._id) === seriesId)?.name ?? row.name, edition: row.editionNumber ?? 1 },
            categories: categories.filter(item => sameId(item.tournamentId, row._id)).map(item => ({
              label: categoryLabel(item),
              champion: item.results?.championName ? { name: item.results.championName, team: item.results.championTeam } : null,
            })),
          };
        }),
        meta: { page: query.page, limit: query.limit, total },
      };
    },

    detail: async (_user, tournamentId) => {
      const tournament = await completedTournament(tournamentId);
      const seriesId = tournament.seriesId ?? tournament._id;
      const [editions, categories] = await Promise.all([
        models.tournaments.find({ $or: [{ seriesId }, { _id: seriesId }], status: { $ne: 'draft' } })
          .sort({ editionNumber: 1, startsAt: 1 }).select('name status editionNumber startsAt').lean(),
        models.tournament_categories.find({ tournamentId, drawStatus: 'locked' }).sort({ createdAt: 1, _id: 1 }).lean(),
      ]);
      return {
        tournament: {
          id: String(tournament._id), name: tournament.name, venue: tournament.venue ?? '',
          startsAt: tournament.startsAt ?? null, endsAt: tournament.endsAt ?? null, completedAt: tournament.completedAt ?? null,
          edition: tournament.editionNumber ?? 1,
        },
        editions: editions.map(item => ({
          id: String(item._id), name: item.name, edition: item.editionNumber ?? 1, status: item.status,
          startsAt: item.startsAt ?? null, current: sameId(item._id, tournament._id),
        })),
        categories: categories.map(category => ({
          id: String(category._id), label: categoryLabel(category), format: category.format,
          champion: category.results?.championName ? { name: category.results.championName, team: category.results.championTeam } : null,
          runnerUp: category.results?.runnerUpName ? { name: category.results.runnerUpName, team: category.results.runnerUpTeam } : null,
          third: category.results?.thirdNames ?? [],
        })),
      };
    },

    /** Finished matches of one category with per-game scores. */
    matches: async (_user, tournamentId, categoryId, query) => {
      await completedTournament(tournamentId);
      const filter = { tournamentId, categoryId, status: { $in: ['completed', 'walkover'] } };
      const [rows, total] = await Promise.all([
        models.matches.find(filter).sort({ stage: -1, groupKey: 1, roundNo: 1, position: 1 })
          .skip((query.page - 1) * query.limit).limit(query.limit).lean(),
        models.matches.countDocuments(filter),
      ]);
      const entries = await models.tournament_registrations.find({ _id: { $in: rows.flatMap(row => [row.entryA, row.entryB]).filter(Boolean) } })
        .select('playerIds teamName').lean();
      const names = await namesFor(models, entries);
      return {
        data: rows.map(row => ({
          round: row.round, stage: row.stage, gameNumber: row.gameNumber ?? null, outcomeType: row.outcomeType ?? null,
          games: (row.score?.sets ?? []).map(game => ({ a: game.a, b: game.b })),
          sides: ['A', 'B'].map(side => {
            const entry = names.get(String(row[`entry${side}`]));
            return { name: entry?.name ?? row[`label${side}`] ?? 'TBD', team: entry?.team ?? 'None', winner: sameId(row.winnerRegistrationId, row[`entry${side}`]) };
          }),
        })),
        meta: { page: query.page, limit: query.limit, total },
      };
    },

    /**
     * Player record. Own profile: every entry in a non-draft tournament. Other players:
     * public results of completed tournaments only.
     */
    record: async (viewer, playerId, query) => {
      const player = await models.users.findOne({ _id: playerId, roles: 'player', status: 'active' })
        .select('profile.firstName profile.lastName profile.suffix profile.team').lean();
      if (!player) fail(404, 'NOT_FOUND', 'Player not found');
      const own = sameId(viewer._id, playerId);
      const visibleTournaments = await models.tournaments.find({ status: own ? { $ne: 'draft' } : 'completed' }).select('_id').lean();
      const filter = {
        playerIds: new mongoose.Types.ObjectId(String(playerId)), status: { $in: RECORD_STATUSES },
        tournamentId: { $in: visibleTournaments.map(item => item._id) }, categoryId: { $exists: true },
      };
      if (!own) filter.status = { $in: ['active', 'disqualified', 'withdrawn'] };
      const [entries, total, all] = await Promise.all([
        models.tournament_registrations.find(filter).sort({ createdAt: -1, _id: -1 })
          .skip((query.page - 1) * query.limit).limit(query.limit).lean(),
        models.tournament_registrations.countDocuments(filter),
        models.tournament_registrations.find(filter).select('_id tournamentId').lean(),
      ]);
      const allIds = all.map(entry => entry._id);
      const outcomes = allIds.length ? await models.matches.aggregate([
        { $match: {
          registrationIds: { $in: allIds }, status: { $in: ['completed', 'walkover'] },
          $or: [{ outcomeType: { $nin: [null, ''] } }, { winnerRegistrationId: { $ne: null } }],
        } },
        { $unwind: '$registrationIds' },
        { $match: { registrationIds: { $in: allIds } } },
        { $group: {
          _id: '$registrationIds',
          wins: { $sum: { $cond: [{ $eq: ['$winnerRegistrationId', '$registrationIds'] }, 1, 0] } },
          played: { $sum: 1 },
        } },
      ]) : [];
      const summary = {
        tournaments: new Set(all.map(entry => String(entry.tournamentId))).size, entries: all.length,
        wins: outcomes.reduce((sum, item) => sum + item.wins, 0),
        losses: outcomes.reduce((sum, item) => sum + item.played - item.wins, 0),
      };
      const [tournaments, categories, matches] = await Promise.all([
        models.tournaments.find({ _id: { $in: entries.map(entry => entry.tournamentId) } }).select('name status startsAt endsAt').lean(),
        models.tournament_categories.find({ _id: { $in: entries.map(entry => entry.categoryId) } }).lean(),
        models.matches.find({ registrationIds: { $in: entries.map(entry => entry._id) }, status: { $in: ['completed', 'walkover'] } })
          .sort({ stage: -1, roundNo: 1, position: 1 }).lean(),
      ]);
      const opponents = await models.tournament_registrations.find({ _id: { $in: matches.flatMap(match => [match.entryA, match.entryB]).filter(Boolean) } })
        .select('playerIds teamName').lean();
      const names = await namesFor(models, [...entries, ...opponents]);
      return {
        player: { name: displayName(player), team: player.profile?.team || 'None', own },
        summary,
        data: entries.map(entry => {
          const tournament = tournaments.find(item => sameId(item._id, entry.tournamentId));
          const category = categories.find(item => sameId(item._id, entry.categoryId));
          const placement = category?.results?.placementOrder?.find(item => sameId(item.registrationId, entry._id));
          const entryMatches = matches.filter(match => (match.registrationIds ?? []).some(id => sameId(id, entry._id)));
          const self = names.get(String(entry._id));
          const partner = entry.playerIds.filter(id => !sameId(id, playerId));
          return {
            tournament: { id: String(entry.tournamentId), name: tournament?.name ?? 'Tournament', status: tournament?.status ?? '', startsAt: tournament?.startsAt ?? null },
            category: categoryLabel(category ?? {}),
            team: self?.team ?? 'None',
            partner: partner.length ? (self?.players ?? []).filter(item => !sameId(item.id, playerId)).map(item => item.name).join(' / ') : null,
            status: own ? entry.status : undefined,
            placement: placement ? { rank: placement.rank, label: PLACE_LABELS[placement.rank] ?? `Rank ${placement.rank}` } : null,
            wins: entryMatches.filter(match => matchOutcome(match, entry._id) === 'W').length,
            losses: entryMatches.filter(match => matchOutcome(match, entry._id) === 'L').length,
            matches: entryMatches.filter(hasResult).map(match => {
              const side = sameId(match.entryA, entry._id) ? 'A' : 'B';
              const other = side === 'A' ? 'B' : 'A';
              const opponent = names.get(String(match[`entry${other}`]));
              return {
                round: match.round, gameNumber: match.gameNumber ?? null, outcomeType: match.outcomeType ?? null,
                result: matchOutcome(match, entry._id),
                opponent: opponent ? { name: opponent.name, team: opponent.team } : null,
                games: (match.score?.sets ?? []).map(game => (side === 'A' ? `${game.a}-${game.b}` : `${game.b}-${game.a}`)),
              };
            }),
          };
        }),
        meta: { page: query.page, limit: query.limit, total },
      };
    },
  };
}
