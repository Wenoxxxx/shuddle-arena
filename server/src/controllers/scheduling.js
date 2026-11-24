import { withoutDeletedEntries } from '../services/deleted-users.js';
import { playerName } from '../../../shared/player-name.mjs';
import { id } from '../validators/common.js';
import { escapeRegex, fail } from '../utils/http.js';
import { createSchedulingService } from '../services/scheduling.js';

// Raw conflict codes never reach the UI: organisers only see the human-readable message.
const publicConflict = conflict => Object.fromEntries(Object.entries(conflict).filter(([key]) => key !== 'type'));

export function createSchedulingController(models, connection) {
  const service = createSchedulingService(models, connection);
  return {
    fit: async (req,res) => res.json({ data:await service.fit(req.user,id.parse(req.params.id),req.input,req.query.locked === "true") }),
    configure: async (req,res) => res.json({ data:await service.configure(req.user,id.parse(req.params.id),req.input) }),
    getManager: async (req, res) => {
      const result = await service.getManager(req.user, id.parse(req.params.id), req.queryInput);
      res.json({ data: { ...result, conflicts: result.conflicts.map(publicConflict) } });
    },
    saveSettings: async (req, res) => {
      res.json({ data: await service.saveSettings(req.user, id.parse(req.params.id), req.input) });
    },
    createCourt: async (req, res) => {
      const { scheduleRevision, ...input } = req.input;
      res.status(201).json({ data: await service.createCourt(req.user, id.parse(req.params.id), input, scheduleRevision) });
    },
    generate: async (req, res) => {
      res.json({ data: await service.generate(req.user, id.parse(req.params.id), req.input.scheduleRevision, req.input.remaining) });
    },
    edit: async (req, res) => {
      res.json({ data: await service.edit(req.user, id.parse(req.params.id), id.parse(req.params.matchId), req.input) });
    },
    swap: async (req, res) => {
      res.json({ data: await service.swap(req.user, id.parse(req.params.id), req.input) });
    },
    earliestPreview: async (req, res) => {
      res.json({ data: await service.earliest(req.user, id.parse(req.params.id), id.parse(req.params.matchId)) });
    },
    moveEarliest: async (req, res) => {
      res.json({ data: await service.moveToEarliest(req.user, id.parse(req.params.id), id.parse(req.params.matchId), req.input.scheduleRevision) });
    },
    conflicts: async (req, res) => {
      const result = await service.getConflicts(req.user, id.parse(req.params.id), req.queryInput);
      res.json({ ...result, data: result.data.map(publicConflict) });
    },
    publish: async (req, res) => {
      res.json({ data: await service.publish(req.user, id.parse(req.params.id), req.input.scheduleRevision) });
    },
    cancelCourt: async (req, res) => {
      res.json({ data: await service.cancelCourt(req.user, id.parse(req.params.id), id.parse(req.params.courtId), req.input.scheduleRevision) });
    },
    playerSchedule: async (req, res) => {
      res.json(await service.getPlayerSchedule(req.user, id.parse(req.params.id), req.queryInput));
    },
    myMatches: async (req, res) => {
      res.json({ data: await service.getMyMatches(req.user, req.queryInput) });
    },
    organizerPlayers: async (req, res) => {
      const query = req.queryInput;
      const tournamentId = id.parse(query.tournamentId);
      const managedIds = await models.tournament_organizers.find({
        userId: req.user._id, status: { $ne: 'revoked' },
      }).distinct('tournamentId');
      if (!managedIds.some(value => String(value) === String(tournamentId))) {
        fail(403, 'FORBIDDEN', 'You do not manage that tournament');
      }
      const filter = { tournamentId, status: 'active', paymentStatus: 'paid' };
      if (query.categoryId) filter.categoryId = id.parse(query.categoryId);
      if (query.q) {
        const terms = query.q.trim().split(/\s+/).map(term => new RegExp(escapeRegex(term), 'i'));
        const users = await models.users.find({
          $and: terms.map(regex => ({ $or: [{ 'profile.firstName': regex }, { 'profile.lastName': regex }, { 'profile.suffix': regex }] })),
        }).select('_id').lean();
        const regex = new RegExp(escapeRegex(query.q.trim()), 'i');
        filter.$or = [
          { teamName: regex }, { entryCode: regex },
          { playerIds: { $in: users.map(user => user._id) } },
        ];
      }
      Object.assign(filter, await withoutDeletedEntries(models, { tournamentId }));
      const page = Number(query.page ?? 1);
      const limit = Number(query.limit ?? 20);
      const [entries, total] = await Promise.all([
        models.tournament_registrations.find(filter).select('_id categoryId playerIds teamName entryCode')
          .sort({ categoryId: 1, teamName: 1, _id: 1 })
          .skip((page - 1) * limit).limit(limit).lean(),
        models.tournament_registrations.countDocuments(filter),
      ]);
      const [users, categories, groups] = await Promise.all([
        models.users.find({ _id: { $in: entries.flatMap(entry => entry.playerIds) } })
          .select('profile.firstName profile.lastName profile.suffix').lean(),
        models.tournament_categories.find({ tournamentId }).select('type gender ageGroup levelLabel drawStatus').lean(),
        models.matches.find({ tournamentId, stage: 'group' }).select('categoryId groupKey entryA entryB').lean(),
      ]);
      const userNames = new Map(users.map(user => [String(user._id), playerName(user.profile)]));
      const categoryById = new Map(categories.map(category => [String(category._id), category]));
      const groupByEntry = new Map();
      for (const match of groups) {
        for (const entryId of [match.entryA, match.entryB]) {
          if (entryId) groupByEntry.set(String(entryId), `Bracket ${match.groupKey}`);
        }
      }
      const data = entries.map(entry => {
        const category = categoryById.get(String(entry.categoryId));
        return {
          id: entry._id,
          names: entry.playerIds.map(playerId => userNames.get(String(playerId))).filter(Boolean),
          category: category ? [
            { mens: "Men's", womens: "Women's", mixed: 'Mixed' }[category.gender],
            category.type === 'doubles' ? 'Doubles' : 'Singles',
            category.ageGroup, category.levelLabel,
          ].filter(Boolean).join(' · ') : 'Category',
          categoryId: entry.categoryId,
          team: entry.teamName || 'None',
          entryCode: entry.entryCode ?? '',
          group: category?.drawStatus === 'locked' ? groupByEntry.get(String(entry._id)) ?? null : null,
        };
      });
      res.json({ data, meta: { page, limit, total } });
    },
  };
}
