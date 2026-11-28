import mongoose from 'mongoose';
import { changed, clean, idOf } from '../core.js';
import { ensureStoredFile, putOne, putRoot, syncRows } from '../rows.js';
import { clearTables, lookup, pick, plainSpec, present, shapeFields, unset, want, when, first } from './helpers.js';

const { ObjectId } = mongoose.Types;
const vars = (name, value, body) => ({ $let: { vars: { [name]: value }, in: body } });
const anyOf = (...paths) => ({ $or: paths.map(path => ({ $ne: [{ $ifNull: [path, null] }, null] })) });

const TOURNAMENT_ROOT = shapeFields('tournaments').filter(field => !['organizerId', 'posterImage', 'payment', 'scoringSettings', 'postponement', 'contactPerson'].includes(field));
const TOURNAMENT_CHILDREN = [['tournament_payment_settings', 'tournamentId'], ['tournament_scoring_settings', 'tournamentId'], ['tournament_round_overrides', 'tournamentId'], ['tournament_postponements', 'tournamentId']];

function imageObject(fileIdPath, rowsPath) {
  return when({ $ne: [{ $ifNull: [fileIdPath, null] }, null] }, vars('f', first(rowsPath), {
    fileId: fileIdPath, contentType: '$$f.contentType', size: '$$f.sizeBytes',
    originalName: when({ $gt: [{ $strLenCP: { $ifNull: ['$$f.filename', ''] } }, 0] }, '$$f.filename'), uploadedAt: '$$f.uploadedAt',
  }));
}

export const tournaments = {
  ...plainSpec('tournaments'),
  rootFields: new Set(TOURNAMENT_ROOT),
  async rewrite(filter, ctx) {
    const value = filter.organizerId;
    if (value == null || (typeof value === 'object' && !value.$in && !value._bsontype)) return null;
    const ids = await ctx.table('tournament_organizers').distinct('tournamentId', { userId: value.$in ? { $in: value.$in } : value, role: 'main', status: { $ne: 'revoked' } }, { session: ctx.session });
    return { _id: { $in: ids } };
  },
  read(need) {
    const stages = [];
    if (want(need, 'organizerId')) {
      stages.push(lookup('tournament_organizers', '_id', 'tournamentId', '__main', [
        { $match: { role: 'main', status: { $ne: 'revoked' } } }, { $sort: { _id: 1 } }, { $limit: 1 }, { $project: { userId: 1 } },
      ]), { $addFields: { organizerId: { $first: '$__main.userId' } } }, ...unset('__main'));
    }
    if (want(need, 'posterImage')) {
      stages.push(lookup('stored_files', 'posterFileId', '_id', '__poster'), { $addFields: { posterImage: imageObject('$posterFileId', '$__poster') } }, ...unset('__poster'));
    }
    stages.push({ $addFields: {
      contactPerson: when(anyOf('$contactName', '$contactPhone', '$contactEmail'), { name: '$contactName', phone: '$contactPhone', email: '$contactEmail' }),
    } });
    if (want(need, 'payment')) {
      stages.push(lookup('tournament_payment_settings', '_id', 'tournamentId', '__payment', [lookup('stored_files', 'qrFileId', '_id', 'qr')]), { $addFields: {
        payment: when(present('$__payment'), vars('p', first('$__payment'), {
          gcashQrUrl: '$$p.gcashQrUrl', qrImage: imageObject('$$p.qrFileId', '$$p.qr'), bankDetails: '$$p.bankDetails',
          paymentDeadline: '$$p.paymentDeadline', reminderLeadHours: '$$p.reminderLeadHours',
          refundPolicyText: '$$p.refundPolicyText', withdrawalCutoff: '$$p.withdrawalCutoff',
        })),
      } }, ...unset('__payment'));
    }
    if (want(need, 'scoringSettings')) {
      stages.push(
        lookup('tournament_scoring_settings', '_id', 'tournamentId', '__scoring'),
        lookup('tournament_round_overrides', '_id', 'tournamentId', '__overrides', [{ $sort: { position: 1, _id: 1 } }]),
        { $addFields: {
          scoringSettings: when({ $or: [present('$__scoring'), present('$__overrides')] }, vars('s', first('$__scoring'), {
            pointsPerGame: '$$s.pointsPerGame', winBy: '$$s.winBy', cap: '$$s.cap', gamesPerMatch: '$$s.gamesPerMatch',
            roundOverrides: when(present('$__overrides'), { $map: { input: '$__overrides', as: 'o', in: {
              round: '$$o.round', pointsPerGame: '$$o.pointsPerGame', winBy: '$$o.winBy', cap: '$$o.cap', gamesPerMatch: '$$o.gamesPerMatch',
            } } }),
            youreNextMinutes: '$$s.youreNextMinutes',
            umpireSettings: when(anyOf('$$s.umpireWrongAttemptLimit', '$$s.umpireCooldownMinutes', '$$s.umpireStartEarlyMinutes', '$$s.umpireDefaultTimerMinutes'), {
              wrongAttemptLimit: '$$s.umpireWrongAttemptLimit', cooldownMinutes: '$$s.umpireCooldownMinutes',
              startEarlyMinutes: '$$s.umpireStartEarlyMinutes', defaultTimerMinutes: '$$s.umpireDefaultTimerMinutes',
            }),
            walkoverPointCredit: when(anyOf('$$s.walkoverWinnerPoints', '$$s.walkoverLoserPoints'), {
              winnerPoints: '$$s.walkoverWinnerPoints', loserPoints: '$$s.walkoverLoserPoints',
            }),
            restRequired: '$$s.restRequired',
          })),
        } },
        ...unset('__scoring', '__overrides'),
      );
    }
    if (want(need, 'postponement')) {
      stages.push(lookup('tournament_postponements', '_id', 'tournamentId', '__postponed', [{ $sort: { createdAt: -1, _id: -1 } }, { $limit: 1 }]), { $addFields: {
        postponement: when(present('$__postponed'), vars('p', first('$__postponed'), {
          previousStartsAt: '$$p.previousStartsAt', previousEndsAt: '$$p.previousEndsAt', startsAt: '$$p.startsAt', endsAt: '$$p.endsAt',
          reason: '$$p.reason', by: '$$p.postponedBy',
        })),
      } }, ...unset('__postponed'));
    }
    stages.push(...unset('posterFileId', 'contactName', 'contactPhone', 'contactEmail'));
    return stages;
  },
  async write(ctx, doc, previous) {
    const id = doc._id;
    if (doc.posterImage?.fileId && changed(previous, doc, ['posterImage'])) {
      await ensureStoredFile(ctx, 'tournament_media', doc.posterImage.fileId, doc.posterImage);
    }
    await putRoot(ctx, 'tournaments', {
      // "Missing means badminton" (services/sports.js); the core row always names its sport.
      _id: id, ...pick(doc, TOURNAMENT_ROOT), sport: doc.sport ?? 'badminton', posterFileId: doc.posterImage?.fileId ?? null,
      contactName: doc.contactPerson?.name, contactPhone: doc.contactPerson?.phone, contactEmail: doc.contactPerson?.email,
    }, { insert: !previous });
    if (doc.organizerId && changed(previous, doc, ['organizerId'])) await ensureMainOrganizer(ctx, id, doc.organizerId);
    if (changed(previous, doc, ['payment'])) {
      const payment = doc.payment;
      if (payment?.qrImage?.fileId) await ensureStoredFile(ctx, 'tournament_media', payment.qrImage.fileId, payment.qrImage);
      await putOne(ctx, 'tournament_payment_settings', 'tournamentId', id, payment ? clean({
        ...pick(payment, ['gcashQrUrl', 'bankDetails', 'paymentDeadline', 'reminderLeadHours', 'refundPolicyText', 'withdrawalCutoff']),
        qrFileId: payment.qrImage?.fileId ?? null,
      }) : null);
    }
    if (changed(previous, doc, ['scoringSettings'])) {
      const settings = doc.scoringSettings;
      await putOne(ctx, 'tournament_scoring_settings', 'tournamentId', id, settings ? clean({
        ...pick(settings, ['pointsPerGame', 'winBy', 'cap', 'gamesPerMatch', 'youreNextMinutes', 'restRequired']),
        umpireWrongAttemptLimit: settings.umpireSettings?.wrongAttemptLimit,
        umpireCooldownMinutes: settings.umpireSettings?.cooldownMinutes,
        umpireStartEarlyMinutes: settings.umpireSettings?.startEarlyMinutes,
        umpireDefaultTimerMinutes: settings.umpireSettings?.defaultTimerMinutes,
        walkoverWinnerPoints: settings.walkoverPointCredit?.winnerPoints,
        walkoverLoserPoints: settings.walkoverPointCredit?.loserPoints,
      }) : null);
      const seen = new Set();
      const overrides = (settings?.roundOverrides ?? []).filter(item => item.round && !seen.has(item.round) && seen.add(item.round));
      await syncRows(ctx, 'tournament_round_overrides', 'tournamentId', id, overrides.map((item, position) => ({
        round: item.round, position, ...pick(item, ['pointsPerGame', 'winBy', 'cap', 'gamesPerMatch']),
      })), { key: ['round'] });
    }
    if (changed(previous, doc, ['postponement'])) {
      if (doc.postponement) {
        // Each postponement is kept; the latest one is the tournament's postponement.
        await ctx.table('tournament_postponements').insertOne(clean({
          _id: new ObjectId(), tournamentId: id,
          ...pick(doc.postponement, ['previousStartsAt', 'previousEndsAt', 'startsAt', 'endsAt', 'reason']),
          postponedBy: doc.postponement.by ?? null, createdAt: ctx.now,
        }), { session: ctx.session });
      } else {
        await ctx.table('tournament_postponements').deleteMany({ tournamentId: id }, { session: ctx.session });
      }
    }
  },
  async remove(ctx, ids) {
    await ctx.table('tournaments').deleteMany({ _id: { $in: ids } }, { session: ctx.session });
    for (const [child, fk] of TOURNAMENT_CHILDREN) await ctx.table(child).deleteMany({ [fk]: { $in: ids } }, { session: ctx.session });
  },
  removeAll: ctx => clearTables(ctx, 'tournaments', TOURNAMENT_CHILDREN.map(([child]) => child)),
};

/** tournaments.organizerId is the active main row of tournament_organizers. */
async function ensureMainOrganizer(ctx, tournamentId, userId) {
  const organizers = ctx.table('tournament_organizers');
  const current = await organizers.findOne({ tournamentId, role: 'main', status: { $ne: 'revoked' } }, { session: ctx.session });
  if (current && idOf(current.userId) === idOf(userId)) return;
  if (current) await organizers.updateOne({ _id: current._id }, { $set: { role: 'co' } }, { session: ctx.session });
  const existing = await organizers.findOne({ tournamentId, userId }, { session: ctx.session });
  if (existing) await organizers.updateOne({ _id: existing._id }, { $set: { role: 'main', status: 'active' } }, { session: ctx.session });
  else await organizers.insertOne({ _id: new ObjectId(), tournamentId, userId, role: 'main', status: 'active', createdAt: ctx.now }, { session: ctx.session });
}

export const tournament_organizers = plainSpec('tournament_organizers', {
  async write(ctx, doc, previous) {
    if (!previous && doc.role === 'main') {
      // Creating a tournament already wrote its main row (organizerId); an explicit main row replaces it.
      const existing = await ctx.table('tournament_organizers').findOne({ tournamentId: doc.tournamentId, userId: doc.userId }, { session: ctx.session });
      if (existing?.role === 'main') await ctx.table('tournament_organizers').deleteOne({ _id: existing._id }, { session: ctx.session });
    }
    await putRoot(ctx, 'tournament_organizers', this.toRoot(doc), { insert: !previous });
  },
});
export const organizer_invites = plainSpec('organizer_invites');
export const court_blocks = plainSpec('court_blocks');

const STAGES = ['bracket', 'knockout'];
const FORMAT_FIELDS = ['pointsPerGame', 'winBy', 'cap', 'gamesPerMatch', 'slotMinutes'];
const CATEGORY_ROOT = shapeFields('tournament_categories').filter(field => !['stageFormats', 'legacyRoundFormats', 'results'].includes(field));
const CATEGORY_CHILDREN = [['stage_formats', 'categoryId'], ['category_round_formats', 'categoryId'], ['category_placements', 'categoryId']];

export const tournament_categories = {
  ...plainSpec('tournament_categories'),
  rootFields: new Set(CATEGORY_ROOT),
  read(need) {
    const stages = [];
    if (want(need, 'stageFormats')) {
      stages.push(lookup('stage_formats', '_id', 'categoryId', '__stages'), { $addFields: {
        stageFormats: when(present('$__stages'), Object.fromEntries(STAGES.map(stage => [stage, vars('row',
          { $first: { $filter: { input: '$__stages', as: 'item', cond: { $eq: ['$$item.stage', stage] } } } },
          when({ $ne: [{ $ifNull: ['$$row', null] }, null] }, Object.fromEntries(FORMAT_FIELDS.map(field => [field, `$$row.${field}`])))),
        ]))),
      } }, ...unset('__stages'));
    }
    if (want(need, 'legacyRoundFormats')) {
      stages.push(lookup('category_round_formats', '_id', 'categoryId', '__rounds', [{ $sort: { _id: 1 } }]), { $addFields: {
        legacyRoundFormats: when(present('$__rounds'), { $map: { input: '$__rounds', as: 'r', in: {
          round: '$$r.round', ...Object.fromEntries(FORMAT_FIELDS.map(field => [field, `$$r.${field}`])),
        } } }),
      } }, ...unset('__rounds'));
    }
    if (want(need, 'results')) {
      // Champion, runner-up and third are placement ranks 1, 2 and 3; their names are added in finish().
      stages.push(lookup('category_placements', '_id', 'categoryId', '__placements', [{ $sort: { placementRank: 1, _id: 1 } }]), { $addFields: {
        results: when({ $or: [present('$__placements'), { $ne: [{ $ifNull: ['$resultsCompletedAt', null] }, null] }, { $ne: [{ $ifNull: ['$resultsSource', null] }, null] }] }, {
          completedAt: '$resultsCompletedAt', source: '$resultsSource',
          championRegistrationId: { $ifNull: [{ $first: { $map: { input: { $filter: { input: '$__placements', as: 'p', cond: { $eq: ['$$p.placementRank', 1] } } }, as: 'p', in: '$$p.registrationId' } } }, null] },
          runnerUpRegistrationId: { $ifNull: [{ $first: { $map: { input: { $filter: { input: '$__placements', as: 'p', cond: { $eq: ['$$p.placementRank', 2] } } }, as: 'p', in: '$$p.registrationId' } } }, null] },
          thirdRegistrationIds: { $map: { input: { $filter: { input: '$__placements', as: 'p', cond: { $eq: ['$$p.placementRank', 3] } } }, as: 'p', in: '$$p.registrationId' } },
          placementOrder: { $map: { input: '$__placements', as: 'p', in: { rank: '$$p.placementRank', registrationId: '$$p.registrationId' } } },
        }),
      } }, ...unset('__placements'));
    }
    stages.push(...unset('resultsCompletedAt', 'resultsSource'));
    return stages;
  },
  async finish(docs, ctx) {
    const withResults = docs.filter(doc => doc.results);
    if (!withResults.length) return docs;
    const { entryNames } = await import('./names.js');
    const ids = withResults.flatMap(doc => doc.results.placementOrder.map(item => item.registrationId));
    const names = await entryNames(ctx, ids);
    for (const doc of withResults) {
      const results = doc.results;
      const entry = id => names.get(idOf(id));
      results.championPlayerIds = entry(results.championRegistrationId)?.playerIds ?? [];
      results.championName = entry(results.championRegistrationId)?.name ?? '';
      results.championTeam = entry(results.championRegistrationId)?.team ?? 'None';
      results.runnerUpPlayerIds = entry(results.runnerUpRegistrationId)?.playerIds ?? [];
      results.runnerUpName = entry(results.runnerUpRegistrationId)?.name ?? '';
      results.runnerUpTeam = entry(results.runnerUpRegistrationId)?.team ?? 'None';
      results.thirdNames = results.thirdRegistrationIds.map(id => entry(id)?.name ?? 'Entry');
      results.placementOrder = results.placementOrder.map(item => ({ ...item, name: entry(item.registrationId)?.name ?? 'Entry', team: entry(item.registrationId)?.team ?? 'None' }));
    }
    return docs;
  },
  async write(ctx, doc, previous) {
    const id = doc._id;
    await putRoot(ctx, 'tournament_categories', {
      _id: id, ...pick(doc, CATEGORY_ROOT),
      resultsCompletedAt: doc.results?.completedAt ?? null, resultsSource: doc.results?.source ?? null,
    }, { insert: !previous });
    if (changed(previous, doc, ['stageFormats'])) {
      await syncRows(ctx, 'stage_formats', 'categoryId', id, STAGES.filter(stage => doc.stageFormats?.[stage]).map(stage => ({
        stage, ...pick(doc.stageFormats[stage], FORMAT_FIELDS),
      })), { key: ['stage'] });
    }
    if (changed(previous, doc, ['legacyRoundFormats'])) {
      const seen = new Set();
      await syncRows(ctx, 'category_round_formats', 'categoryId', id, (doc.legacyRoundFormats ?? [])
        .filter(item => item.round && !seen.has(item.round) && seen.add(item.round))
        .map(item => ({ round: item.round, ...pick(item, FORMAT_FIELDS) })), { key: ['round'], ordered: true });
    }
    if (changed(previous, doc, ['results'])) {
      const results = doc.results;
      const seen = new Set();
      const rows = [];
      const add = (registrationId, placementRank) => {
        if (!registrationId || seen.has(idOf(registrationId))) return;
        seen.add(idOf(registrationId));
        rows.push({ registrationId, placementRank });
      };
      for (const item of results?.placementOrder ?? []) add(item.registrationId, item.rank);
      add(results?.championRegistrationId, 1);
      add(results?.runnerUpRegistrationId, 2);
      for (const third of results?.thirdRegistrationIds ?? []) add(third, 3);
      await syncRows(ctx, 'category_placements', 'categoryId', id, rows, { key: ['registrationId'], ordered: true });
    }
  },
  async remove(ctx, ids) {
    await ctx.table('tournament_categories').deleteMany({ _id: { $in: ids } }, { session: ctx.session });
    for (const [child, fk] of CATEGORY_CHILDREN) await ctx.table(child).deleteMany({ [fk]: { $in: ids } }, { session: ctx.session });
  },
  removeAll: ctx => clearTables(ctx, 'tournament_categories', CATEGORY_CHILDREN.map(([child]) => child)),
};

const COURT_ROOT = shapeFields('tournament_courts').filter(field => !['windows', 'courtListingId'].includes(field));
export const tournament_courts = {
  ...plainSpec('tournament_courts', { renames: { courtListingId: 'courtId' }, drop: ['windows'] }),
  read: need => [
    { $addFields: { courtListingId: { $ifNull: ['$courtId', null] } } }, ...unset('courtId'),
    ...(want(need, 'windows') ? [
      lookup('court_windows', '_id', 'tournamentCourtId', '__windows', [{ $sort: { _id: 1 } }]),
      { $addFields: { windows: { $map: { input: '$__windows', as: 'w', in: { startAt: '$$w.startAt', endAt: '$$w.endAt' } } } } },
      ...unset('__windows'),
    ] : []),
  ],
  async write(ctx, doc, previous) {
    await putRoot(ctx, 'tournament_courts', { _id: doc._id, ...pick(doc, COURT_ROOT), courtId: doc.courtListingId ?? null }, { insert: !previous });
    if (changed(previous, doc, ['windows'])) {
      await syncRows(ctx, 'court_windows', 'tournamentCourtId', doc._id, (doc.windows ?? []).map(window => ({ startAt: window.startAt, endAt: window.endAt })), {
        key: ['startAt', 'endAt'], ordered: true,
      });
    }
  },
  async remove(ctx, ids) {
    await ctx.table('tournament_courts').deleteMany({ _id: { $in: ids } }, { session: ctx.session });
    await ctx.table('court_windows').deleteMany({ tournamentCourtId: { $in: ids } }, { session: ctx.session });
  },
  removeAll: ctx => clearTables(ctx, 'tournament_courts', ['court_windows']),
};
