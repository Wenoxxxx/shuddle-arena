import { changed, clean, idOf, same, toObjectId } from '../core.js';
import { putOne, putRoot, syncRows } from '../rows.js';
import { categoryIdsOf } from './registrations.js';
import { clearTables, first, lookup, pick, plainSpec, present, shapeFields, unset, want, when } from './helpers.js';

const SIDES = ['A', 'B'];
const SOURCE = { sourceGroup: 'sourceGroup', sourceRank: 'sourceRank', sourceQualifier: 'sourceQualifier', sourceMatch: 'sourceMatchId', sourceTake: 'sourceTake' };
const vars = (name, value, body) => ({ $let: { vars: { [name]: value }, in: body } });
const DERIVED = [
  'tournamentId', 'entryA', 'entryB', 'labelA', 'labelB', 'courtId', 'scheduleHistory', 'scoreState', 'loserRegistrationId',
  'resultStats', 'defaultAbsentPlayerIds', 'registrationIds', 'score', 'resultEntry',
  ...SIDES.flatMap(side => Object.keys(SOURCE).map(field => `${field}${side}`)),
];
const MATCH_ROOT = shapeFields('matches').filter(field => !DERIVED.includes(field));
const MATCH_CHILDREN = ['match_entries', 'match_games', 'match_live_state', 'match_court_positions', 'match_absent_players', 'match_schedule_changes', 'match_result_entries'];
const LIVE_FIELDS = ['currentGame', 'serverSide', 'serverPlayerId', 'receiverPlayerId', 'prompt', 'intervalCalled', 'changeEndsCalled', 'gamesWonA', 'gamesWonB', 'matchWinnerSide', 'lastGameWinnerSide'];
const RESULT_ENTRY_FIELDS = ['pointsPerGame', 'gamesPerMatch', 'courtLabel', 'refereeName', 'notes', 'enteredBy', 'enteredAt', 'editedBy', 'editedAt'];
const ENTRY_FIELDS = ['entryA', 'entryB', 'labelA', 'labelB', 'registrationIds', 'loserRegistrationId', ...SIDES.flatMap(side => Object.keys(SOURCE).map(field => `${field}${side}`))];

const plainIds = value => {
  if (value == null) return null;
  if (value._bsontype || typeof value === 'string') return [value];
  if (Array.isArray(value.$in)) return value.$in;
  return null;
};

const sideRow = side => ({ $first: { $filter: { input: '$__entries', as: 'e', cond: { $eq: ['$$e.side', side] } } } });

export const matches = {
  ...plainSpec('matches'),
  rootFields: new Set(MATCH_ROOT),
  async rewrite(filter, ctx) {
    const clauses = [];
    if (filter.tournamentId !== undefined) {
      const categories = await categoryIdsOf(ctx, filter.tournamentId);
      if (categories) clauses.push({ categoryId: { $in: categories } });
    }
    const courts = plainIds(filter.courtId);
    if (courts) {
      const slots = await ctx.table('match_schedule_slots').distinct('matchId', { tournamentCourtId: { $in: await tournamentCourtsFor(ctx, courts) } }, { session: ctx.session });
      clauses.push({ _id: { $in: slots } });
    }
    for (const [field, side] of [['registrationIds', null], ['entryA', 'A'], ['entryB', 'B']]) {
      const ids = plainIds(filter[field]);
      if (!ids) continue;
      const matchIds = await ctx.table('match_entries').distinct('matchId', {
        registrationId: { $in: ids.map(toObjectId) }, ...(side ? { side } : {}),
      }, { session: ctx.session });
      clauses.push({ _id: { $in: matchIds } });
    }
    return clauses.length ? { $and: clauses } : null;
  },
  read(need) {
    // The API's courtId is the court listing when the tournament court has one, else the tournament court.
    const stages = [
      lookup('tournament_courts', 'tournamentCourtId', '_id', '__court', [{ $project: { courtId: 1 } }]),
      { $addFields: { courtId: { $ifNull: [{ $first: '$__court.courtId' }, { $ifNull: ['$tournamentCourtId', null] }] } } },
      ...unset('__court'),
    ];
    if (want(need, 'tournamentId')) {
      stages.push(lookup('tournament_categories', 'categoryId', '_id', '__category', [{ $project: { tournamentId: 1 } }]),
        { $addFields: { tournamentId: { $first: '$__category.tournamentId' } } }, ...unset('__category'));
    }
    if (want(need, ...ENTRY_FIELDS, 'resultStats')) {
      const fields = {};
      for (const side of SIDES) {
        fields[`entry${side}`] = vars('row', sideRow(side), { $ifNull: ['$$row.registrationId', null] });
        for (const [logical, column] of Object.entries(SOURCE)) fields[`${logical}${side}`] = vars('row', sideRow(side), `$$row.${column}`);
        // A known entry's label is set in finish(); an unknown slot shows its placeholder.
        fields[`label${side}`] = vars('row', sideRow(side), { $ifNull: ['$$row.placeholderLabel', 'TBD'] });
      }
      stages.push(lookup('match_entries', '_id', 'matchId', '__entries'), { $addFields: fields }, { $addFields: {
        registrationIds: { $filter: { input: ['$entryA', '$entryB'], as: 'id', cond: { $ne: ['$$id', null] } } },
        loserRegistrationId: { $switch: { branches: [
          { case: { $eq: [{ $ifNull: ['$winnerRegistrationId', null] }, null] }, then: null },
          { case: { $eq: ['$winnerRegistrationId', '$entryA'] }, then: '$entryB' },
          { case: { $eq: ['$winnerRegistrationId', '$entryB'] }, then: '$entryA' },
        ], default: null } },
      } }, ...unset('__entries'));
    }
    const games = want(need, 'score', 'scoreState', 'resultStats');
    if (games) {
      stages.push(lookup('match_games', '_id', 'matchId', '__games', [{ $sort: { gameNo: 1 } }]),
        { $addFields: { __games: { $map: { input: '$__games', as: 'g', in: { a: '$$g.pointsA', b: '$$g.pointsB' } } } } });
    }
    if (want(need, 'score', 'resultStats')) {
      stages.push({ $addFields: {
        score: when({ $or: [present('$__games'), { $ne: [{ $ifNull: ['$resultNote', null] }, null] }] }, {
          sets: '$__games', walkover: { $eq: ['$outcomeType', 'WALKOVER'] }, note: '$resultNote',
        }),
      } });
    }
    if (want(need, 'scoreState')) {
      const position = (side, place) => ({ $ifNull: [{ $first: { $map: {
        input: { $filter: { input: '$__positions', as: 'p', cond: { $and: [{ $eq: ['$$p.side', side] }, { $eq: ['$$p.position', place] }] } } },
        as: 'p', in: '$$p.playerId',
      } } }, null] });
      stages.push(
        lookup('match_live_state', '_id', 'matchId', '__live'),
        lookup('match_court_positions', '_id', 'matchId', '__positions'),
        { $addFields: {
          scoreState: when(present('$__live'), vars('s', first('$__live'), {
            currentGame: '$$s.currentGame', games: '$__games',
            gamesWonA: '$$s.gamesWonA', gamesWonB: '$$s.gamesWonB',
            serverSide: '$$s.serverSide', serverPlayerId: '$$s.serverPlayerId', receiverPlayerId: '$$s.receiverPlayerId',
            courtSides: when(present('$__positions'), Object.fromEntries(SIDES.map(side => [side, { left: position(side, 'left'), right: position(side, 'right') }]))),
            ends: when({ $ne: [{ $ifNull: ['$$s.sideAEnd', null] }, null] }, { A: '$$s.sideAEnd', B: { $cond: [{ $eq: ['$$s.sideAEnd', 'near'] }, 'far', 'near'] } }),
            prompt: '$$s.prompt', matchWinnerSide: '$$s.matchWinnerSide', lastGameWinnerSide: '$$s.lastGameWinnerSide',
            intervalCalled: '$$s.intervalCalled', changeEndsCalled: '$$s.changeEndsCalled',
          })),
        } },
        ...unset('__live', '__positions'),
      );
    }
    if (want(need, 'defaultAbsentPlayerIds')) {
      stages.push(lookup('match_absent_players', '_id', 'matchId', '__absent', [{ $sort: { _id: 1 } }]),
        { $addFields: { defaultAbsentPlayerIds: when(present('$__absent'), '$__absent.playerId') } }, ...unset('__absent'));
    }
    if (want(need, 'scheduleHistory')) {
      stages.push(lookup('match_schedule_changes', '_id', 'matchId', '__history', [
        { $sort: { _id: 1 } }, lookup('tournament_courts', 'tournamentCourtId', '_id', 'court', [{ $project: { courtId: 1 } }]),
      ]), { $addFields: {
        scheduleHistory: when(present('$__history'), { $map: { input: '$__history', as: 'h', in: {
          courtId: { $ifNull: [{ $first: '$$h.court.courtId' }, { $ifNull: ['$$h.tournamentCourtId', null] }] },
          scheduledAt: '$$h.scheduledAt', scheduledEndAt: '$$h.scheduledEndAt',
          changedAt: '$$h.changedAt', changedBy: '$$h.changedBy',
        } } }),
      } }, ...unset('__history'));
    }
    if (want(need, 'resultEntry')) {
      stages.push(lookup('match_result_entries', '_id', 'matchId', '__entry'), { $addFields: {
        resultEntry: when(present('$__entry'), vars('r', first('$__entry'), Object.fromEntries(RESULT_ENTRY_FIELDS.map(field => [field, `$$r.${field}`])))),
      } }, ...unset('__entry'));
    }
    stages.push(...unset('tournamentCourtId', 'resultNote', ...(games ? ['__games'] : [])));
    return stages;
  },
  async finish(docs, ctx, need) {
    if (want(need, 'labelA', 'labelB')) {
      const { entryNames } = await import('./names.js');
      const { entryLabel } = await import('../../services/match-labels.js');
      const names = await entryNames(ctx, docs.flatMap(doc => [doc.entryA, doc.entryB]));
      for (const doc of docs) {
        for (const side of SIDES) {
          const entry = doc[`entry${side}`];
          if (entry) doc[`label${side}`] = entryLabel(names.get(idOf(entry)) ?? { name: 'Entry', team: 'None' });
        }
      }
    }
    if (want(need, 'resultStats')) await addResultStats(docs, ctx);
    return docs;
  },
  async write(ctx, doc, previous) {
    const id = doc._id;
    const courtOf = courtResolver(ctx, doc.categoryId);
    await putRoot(ctx, 'matches', {
      _id: id, ...pick(doc, MATCH_ROOT),
      tournamentCourtId: await courtOf(doc.courtId),
      ...(doc.score ? { resultNote: doc.score.note ?? '' } : {}),
    }, { insert: !previous });
    if (changed(previous, doc, ENTRY_FIELDS)) {
      await syncRows(ctx, 'match_entries', 'matchId', id, SIDES.map(side => {
        const registrationId = doc[`entry${side}`] ?? null;
        const label = doc[`label${side}`];
        return clean({
          side, registrationId,
          placeholderLabel: !registrationId && label && label !== 'TBD' ? label : null,
          ...Object.fromEntries(Object.entries(SOURCE).map(([logical, column]) => [column, doc[`${logical}${side}`]])),
        });
      }), { key: ['side'] });
    }
    if (changed(previous, doc, ['score', 'scoreState'])) {
      const sets = doc.score?.sets ?? [];
      const live = doc.scoreState?.games ?? [];
      // score.sets is the result and wins; while scoring, the live games may be the newer of the two.
      const liveMoved = previous && !same(previous.scoreState?.games, doc.scoreState?.games) && same(previous.score?.sets, doc.score?.sets);
      const games = liveMoved || !sets.length ? live : sets;
      await syncRows(ctx, 'match_games', 'matchId', id, games.map((game, index) => ({ gameNo: index + 1, pointsA: game.a ?? 0, pointsB: game.b ?? 0 })), { key: ['gameNo'] });
    }
    if (changed(previous, doc, ['scoreState'])) {
      const state = doc.scoreState;
      await putOne(ctx, 'match_live_state', 'matchId', id, state ? clean({ ...pick(state, LIVE_FIELDS), sideAEnd: state.ends?.A ?? null }) : null);
      const positions = [];
      for (const side of SIDES) {
        for (const position of ['left', 'right']) {
          const playerId = state?.courtSides?.[side]?.[position];
          if (playerId) positions.push({ side, position, playerId: toObjectId(playerId) });
        }
      }
      await syncRows(ctx, 'match_court_positions', 'matchId', id, positions, { key: ['side', 'position'] });
    }
    if (changed(previous, doc, ['defaultAbsentPlayerIds'])) {
      const seen = new Set();
      await syncRows(ctx, 'match_absent_players', 'matchId', id, (doc.defaultAbsentPlayerIds ?? [])
        .filter(playerId => playerId && !seen.has(idOf(playerId)) && seen.add(idOf(playerId))).map(playerId => ({ playerId })), { key: ['playerId'], ordered: true });
    }
    if (changed(previous, doc, ['scheduleHistory'])) {
      const rows = [];
      for (const item of doc.scheduleHistory ?? []) {
        rows.push({
          tournamentCourtId: await courtOf(item.courtId), scheduledAt: item.scheduledAt ?? null, scheduledEndAt: item.scheduledEndAt ?? null,
          changedAt: item.changedAt ?? ctx.now, changedBy: item.changedBy ?? null,
        });
      }
      await syncRows(ctx, 'match_schedule_changes', 'matchId', id, rows, { key: ['changedAt', 'tournamentCourtId', 'scheduledAt', 'scheduledEndAt'], ordered: true });
    }
    if (changed(previous, doc, ['resultEntry'])) {
      await putOne(ctx, 'match_result_entries', 'matchId', id, doc.resultEntry ? pick(doc.resultEntry, RESULT_ENTRY_FIELDS) : null);
    }
  },
  async remove(ctx, ids) {
    await ctx.table('matches').deleteMany({ _id: { $in: ids } }, { session: ctx.session });
    for (const child of MATCH_CHILDREN) await ctx.table(child).deleteMany({ matchId: { $in: ids } }, { session: ctx.session });
  },
  removeAll: ctx => clearTables(ctx, 'matches', MATCH_CHILDREN),
};

/** Tournament courts a court id can mean: itself, or the courts linked to that court listing. */
async function tournamentCourtsFor(ctx, ids) {
  const objectIds = ids.map(toObjectId);
  const linked = await ctx.table('tournament_courts').distinct('_id', { courtId: { $in: objectIds } }, { session: ctx.session });
  return [...objectIds, ...linked];
}

/**
 * Turn the API's match courtId (a court listing when the tournament court has one, else the tournament court)
 * into the tournament court it stands for. Memoized per write.
 */
function courtResolver(ctx, categoryId) {
  const cache = new Map();
  let tournamentId;
  return async courtId => {
    if (!courtId) return null;
    const key = idOf(courtId);
    if (cache.has(key)) return cache.get(key);
    const courts = ctx.table('tournament_courts');
    let resolved = await courts.findOne({ _id: toObjectId(courtId) }, { session: ctx.session, projection: { _id: 1 } });
    if (!resolved) {
      tournamentId ??= (await ctx.table('tournament_categories').findOne({ _id: categoryId }, { session: ctx.session, projection: { tournamentId: 1 } }))?.tournamentId;
      resolved = await courts.findOne({ courtId: toObjectId(courtId), ...(tournamentId ? { tournamentId } : {}) }, { session: ctx.session, projection: { _id: 1 } });
    }
    // An id that matches no tournament court is kept as is and reported by the migration orphan check.
    const value = resolved?._id ?? toObjectId(courtId);
    cache.set(key, value);
    return value;
  };
}

/** resultStats are derived from the games and the round's rules, as buildMatchResult computes them when a result is saved. */
async function addResultStats(docs, ctx) {
  const decided = docs.filter(doc => doc.outcomeType && ['completed', 'walkover'].includes(doc.status));
  if (!decided.length) return;
  const [{ buildMatchResult }, { resultSettings }, { stageRules }] = await Promise.all([
    import('../../services/scoring.js'), import('../../services/results.js'), import('../../services/category-formats.js'),
  ]);
  const { models } = ctx.layer;
  const categories = await models.tournament_categories.find({ _id: { $in: [...new Set(decided.map(doc => idOf(doc.categoryId)))] } })
    .select('tournamentId stageFormats legacyRoundFormats').session(ctx.session ?? null).lean();
  const tournaments = await models.tournaments.find({ _id: { $in: categories.map(category => category.tournamentId) } })
    .select('sport scoringSettings').session(ctx.session ?? null).lean();
  const categoryById = new Map(categories.map(category => [idOf(category._id), category]));
  const tournamentById = new Map(tournaments.map(tournament => [idOf(tournament._id), tournament]));
  for (const doc of decided) {
    const category = categoryById.get(idOf(doc.categoryId));
    const tournament = tournamentById.get(idOf(category?.tournamentId));
    const settings = { ...resultSettings(tournament), roundOverrides: [{ round: doc.round, ...stageRules(category, tournament, doc) }] };
    const winnerSide = idOf(doc.winnerRegistrationId) && idOf(doc.winnerRegistrationId) === idOf(doc.entryA) ? 'A'
      : idOf(doc.winnerRegistrationId) && idOf(doc.winnerRegistrationId) === idOf(doc.entryB) ? 'B' : null;
    try {
      doc.resultStats = buildMatchResult({
        match: { entryA: doc.entryA, entryB: doc.entryB, score: { sets: doc.score?.sets ?? [] } },
        outcomeType: doc.outcomeType, winnerSide, settings, round: doc.round,
      }).resultStats;
    } catch {
      // Rules missing for an old category: leave the stats out rather than failing the read.
    }
  }
}

const ASSIGNMENT_ROOT = shapeFields('umpire_assignments').filter(field => !['tournamentId', 'courtListingId', 'playerId'].includes(field));
export const umpire_assignments = {
  ...plainSpec('umpire_assignments'),
  rootFields: new Set(ASSIGNMENT_ROOT),
  renames: { playerId: 'umpireId' },
  async rewrite(filter, ctx) {
    const ids = plainIds(filter.tournamentId);
    if (!ids) return null;
    const courts = await ctx.table('tournament_courts').distinct('_id', { tournamentId: { $in: ids.map(toObjectId) } }, { session: ctx.session });
    return { $or: [{ tournamentId: { $in: ids.map(toObjectId) } }, { tournamentCourtId: { $in: courts } }] };
  },
  read: () => [
    lookup('tournament_courts', 'tournamentCourtId', '_id', '__court', [{ $project: { tournamentId: 1, courtId: 1 } }]),
    { $addFields: {
      playerId: '$umpireId',
      tournamentId: { $ifNull: ['$tournamentId', { $first: '$__court.tournamentId' }] },
      courtListingId: when(present('$__court'), { $ifNull: [{ $first: '$__court.courtId' }, null] }),
    } },
    ...unset('__court', 'umpireId'),
  ],
  async write(ctx, doc, previous) {
    await putRoot(ctx, 'umpire_assignments', {
      _id: doc._id, ...pick(doc, ASSIGNMENT_ROOT), umpireId: doc.playerId,
      // D7: the tournament is stored only for pool invites; a court assignment reaches it through the court.
      ...(doc.tournamentCourtId ? {} : { tournamentId: doc.tournamentId ?? null }),
    }, { insert: !previous });
  },
};

export const score_events = plainSpec('score_events');
