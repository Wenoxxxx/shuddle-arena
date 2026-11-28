import { normalizeTeamKey } from '../../services/teams.js';
import { changed, idOf, toObjectId } from '../core.js';
import { ensureCity, ensureStoredFile, putOne, putRoot, syncRows, teamId } from '../rows.js';
import { paymentLookups, paymentStatusExpression } from './money.js';
import { clearTables, fileMeta, first, lookup, pick, plainSpec, present, shapeFields, unset, want, when } from './helpers.js';

const vars = (name, value, body) => ({ $let: { vars: { [name]: value }, in: body } });
const DERIVED = [
  'tournamentId', 'playerIds', 'playerHiddenBy', 'partnerId', 'partnerStatus', 'partnerInvitedAt', 'partnerRespondedAt', 'partnerExpiresAt',
  'partnerInviteReminderSentAt', 'partnerInviteNonce', 'registrantId', 'inviteStatus', 'inviteInvitedAt', 'inviteRespondedAt',
  'inviteExpiresAt', 'inviteReminderSentAt', 'inviteNonce', 'currency', 'teamName', 'teamKey', 'guests', 'paymentStatus',
  'refundStatus', 'withdrawal', 'withdrawalRequest',
];
const REGISTRATION_ROOT = shapeFields('tournament_registrations').filter(field => !DERIVED.includes(field));
const REGISTRATION_CHILDREN = [
  ['registration_players', 'registrationId'], ['registration_invites', 'registrationId'], ['registration_withdrawals', 'registrationId'],
  ['registration_withdrawal_requests', 'registrationId'], ['registration_guests', 'registrationId'],
];
const INVITE_FIELDS = {
  partner: { inviteeId: 'partnerId', status: 'partnerStatus', invitedAt: 'partnerInvitedAt', respondedAt: 'partnerRespondedAt', expiresAt: 'partnerExpiresAt', nonce: 'partnerInviteNonce', reminderSentAt: 'partnerInviteReminderSentAt' },
  registrant: { inviteeId: 'registrantId', status: 'inviteStatus', invitedAt: 'inviteInvitedAt', respondedAt: 'inviteRespondedAt', expiresAt: 'inviteExpiresAt', nonce: 'inviteNonce', reminderSentAt: 'inviteReminderSentAt' },
};
const INVITE_LOGICAL = Object.values(INVITE_FIELDS).flatMap(map => Object.values(map));
const GUEST_FIELDS = ['firstName', 'lastName', 'middleName', 'suffix', 'birthdate', 'sex', 'cityCode', 'relationship', 'consentAt', 'warningAcknowledged'];
const REFUND_STATUS = { pending: 'refund_pending', refunded: 'refunded', denied: 'refund_denied' };

const plainIds = value => {
  if (value == null) return null;
  if (value._bsontype || typeof value === 'string') return [value];
  if (Array.isArray(value.$in)) return value.$in;
  return null;
};

/** Ids of the tournaments' categories, used to filter records that reach their tournament through a category. */
export async function categoryIdsOf(ctx, tournamentFilter) {
  const ids = plainIds(tournamentFilter);
  if (!ids) return null;
  return ctx.table('tournament_categories').distinct('_id', { tournamentId: { $in: ids.map(toObjectId) } }, { session: ctx.session });
}

export const tournament_registrations = {
  ...plainSpec('tournament_registrations'),
  rootFields: new Set(REGISTRATION_ROOT),
  async rewrite(filter, ctx) {
    const clauses = [];
    if (filter.tournamentId !== undefined) {
      const categories = await categoryIdsOf(ctx, filter.tournamentId);
      if (categories) clauses.push({ categoryId: { $in: categories } });
    }
    const players = plainIds(filter.playerIds);
    if (players) {
      const ids = await ctx.table('registration_players').distinct('registrationId', { playerId: { $in: players.map(toObjectId) } }, { session: ctx.session });
      clauses.push({ _id: { $in: ids } });
    }
    for (const [type, field] of [['partner', 'partnerId'], ['registrant', 'registrantId']]) {
      const people = plainIds(filter[field]);
      if (!people || type === 'registrant') continue;
      const ids = await ctx.table('registration_invites').distinct('registrationId', { inviteType: type, inviteeId: { $in: people.map(toObjectId) } }, { session: ctx.session });
      clauses.push({ _id: { $in: ids } });
    }
    if (typeof filter.teamKey === 'string') {
      const team = await ctx.table('teams').findOne({ teamKey: filter.teamKey }, { session: ctx.session, projection: { _id: 1 } });
      clauses.push({ teamId: team?._id ?? null });
    }
    return clauses.length ? { $and: clauses } : null;
  },
  read(need) {
    const stages = [];
    if (want(need, 'tournamentId')) {
      stages.push(lookup('tournament_categories', 'categoryId', '_id', '__category', [{ $project: { tournamentId: 1 } }]),
        { $addFields: { tournamentId: { $first: '$__category.tournamentId' } } }, ...unset('__category'));
    }
    const players = want(need, 'playerIds', 'playerHiddenBy', 'registrantId');
    if (players) {
      stages.push(lookup('registration_players', '_id', 'registrationId', '__players', [{ $sort: { _id: 1 } }]), { $addFields: {
        playerIds: '$__players.playerId',
        playerHiddenBy: when({ $gt: [{ $size: { $filter: { input: '$__players', as: 'p', cond: { $ne: [{ $ifNull: ['$$p.hiddenByPlayerAt', null] }, null] } } } }, 0] },
          { $map: { input: { $filter: { input: '$__players', as: 'p', cond: { $ne: [{ $ifNull: ['$$p.hiddenByPlayerAt', null] }, null] } } }, as: 'p', in: '$$p.playerId' } }),
      } }, ...unset('__players'));
    }
    if (want(need, ...INVITE_LOGICAL)) {
      stages.push(lookup('registration_invites', '_id', 'registrationId', '__invites', [{ $sort: { _id: 1 } }]));
      const fields = {};
      for (const [type, map] of Object.entries(INVITE_FIELDS)) {
        const row = { $first: { $filter: { input: '$__invites', as: 'i', cond: { $eq: ['$$i.inviteType', type] } } } };
        for (const [column, logical] of Object.entries(map)) {
          if (logical === 'registrantId') continue;
          fields[logical] = vars('row', row, `$$row.${column}`);
        }
        if (type === 'registrant') {
          // The registrant is the first entry player unless a registrant invite names someone.
          fields.registrantId = vars('row', row, { $ifNull: ['$$row.inviteeId', players ? { $ifNull: [{ $first: '$playerIds' }, null] } : null] });
        }
      }
      stages.push({ $addFields: fields }, ...unset('__invites'));
    }
    stages.push({ $addFields: { currency: 'PHP' } });
    if (want(need, 'teamName', 'teamKey', 'guests')) {
      stages.push(lookup('teams', 'teamId', '_id', '__team'), { $addFields: {
        teamName: { $ifNull: [{ $first: '$__team.name' }, 'None'] }, teamKey: { $ifNull: [{ $first: '$__team.teamKey' }, null] },
      } }, ...unset('__team'));
    }
    if (want(need, 'guests')) {
      stages.push(lookup('registration_guests', '_id', 'registrationId', '__guests', [
        { $sort: { guestIndex: 1 } }, lookup('cities', 'cityCode', '_id', 'city'), lookup('teams', 'teamId', '_id', 'team'),
      ]), { $addFields: {
        guests: when(present('$__guests'), { $map: { input: '$__guests', as: 'g', in: {
          ...Object.fromEntries(GUEST_FIELDS.map(field => [field, `$$g.${field}`])),
          cityName: { $ifNull: [{ $first: '$$g.city.name' }, ''] },
          teamName: { $ifNull: [{ $first: '$$g.team.name' }, ''] }, teamKey: { $ifNull: [{ $first: '$$g.team.teamKey' }, null] },
        } } }),
      } }, ...unset('__guests'));
    }
    if (want(need, 'paymentStatus', 'refundStatus')) {
      stages.push(...paymentLookups('registrationId', '__payments', '__refunds'), { $addFields: {
        paymentStatus: paymentStatusExpression('$__payments', { $filter: { input: '$__refunds', as: 'r', cond: { $in: ['$$r.status', ['processed', 'refunded']] } } }, { entry: true }),
        refundStatus: vars('latest', { $last: { $sortArray: { input: '$__refunds', sortBy: { createdAt: 1, _id: 1 } } } }, {
          $switch: { branches: Object.entries(REFUND_STATUS).map(([status, value]) => ({ case: { $eq: ['$$latest.status', status] }, then: value })), default: null },
        }),
      } }, ...unset('__payments', '__refunds'));
    }
    if (want(need, 'withdrawal')) {
      stages.push(lookup('registration_withdrawals', '_id', 'registrationId', '__withdrawal'), { $addFields: {
        withdrawal: when(present('$__withdrawal'), vars('w', first('$__withdrawal'), {
          at: '$$w.withdrawnAt', by: '$$w.withdrawnBy', reason: '$$w.reason', note: '$$w.note', beforeCutoff: '$$w.beforeCutoff',
          drawLocked: '$$w.drawLocked', byOrganizer: '$$w.byOrganizer', walkoversConfirmedAt: '$$w.walkoversConfirmedAt', walkoversConfirmedBy: '$$w.walkoversConfirmedBy',
        })),
      } }, ...unset('__withdrawal'));
    }
    if (want(need, 'withdrawalRequest')) {
      stages.push(lookup('registration_withdrawal_requests', '_id', 'registrationId', '__request', [{ $sort: { _id: -1 } }, { $limit: 1 }]), { $addFields: {
        withdrawalRequest: when(present('$__request'), vars('r', first('$__request'), Object.fromEntries(
          ['status', 'reason', 'note', 'requestedBy', 'requestedAt', 'decidedBy', 'decidedAt', 'decisionNote'].map(field => [field, `$$r.${field}`]),
        ))),
      } }, ...unset('__request'));
    }
    stages.push(...unset('teamId'));
    return stages;
  },
  async write(ctx, doc, previous) {
    const id = doc._id;
    const teamKey = doc.teamKey === undefined ? normalizeTeamKey(doc.teamName ?? '') : doc.teamKey;
    await putRoot(ctx, 'tournament_registrations', {
      _id: id, ...pick(doc, REGISTRATION_ROOT), teamId: await teamId(ctx, doc.teamName, teamKey),
    }, { insert: !previous });
    if (changed(previous, doc, ['playerIds', 'playerHiddenBy'])) {
      const hidden = new Set((doc.playerHiddenBy ?? []).map(idOf));
      const wasHidden = new Set((previous?.playerHiddenBy ?? []).map(idOf));
      const seen = new Set();
      const rows = (doc.playerIds ?? []).filter(playerId => !seen.has(idOf(playerId)) && seen.add(idOf(playerId))).map(playerId => ({
        playerId,
        hiddenByPlayerAt: hidden.has(idOf(playerId)) ? (wasHidden.has(idOf(playerId)) ? undefined : doc.updatedAt ?? ctx.now) : null,
      }));
      await syncRows(ctx, 'registration_players', 'registrationId', id, rows, { key: ['playerId'], ordered: true, keep: ['jerseySize', 'hiddenByPlayerAt'] });
    }
    if (changed(previous, doc, INVITE_LOGICAL)) {
      const rows = [];
      for (const [type, map] of Object.entries(INVITE_FIELDS)) {
        const invitee = doc[map.inviteeId];
        const status = doc[map.status];
        if (!invitee || (type === 'registrant' && !status)) continue;
        rows.push({
          inviteType: type, inviteeId: invitee, status: status ?? 'accepted',
          ...Object.fromEntries(['invitedAt', 'respondedAt', 'expiresAt', 'nonce', 'reminderSentAt']
            .filter(column => doc[map[column]] !== undefined).map(column => [column, doc[map[column]]])),
        });
      }
      await syncRows(ctx, 'registration_invites', 'registrationId', id, rows, { key: ['inviteType'] });
    }
    if (changed(previous, doc, ['withdrawal'])) {
      const withdrawal = doc.withdrawal;
      await putOne(ctx, 'registration_withdrawals', 'registrationId', id, withdrawal ? {
        withdrawnAt: withdrawal.at ?? doc.cancelledAt ?? ctx.now, withdrawnBy: withdrawal.by ?? doc.registeredBy,
        ...pick(withdrawal, ['reason', 'note', 'beforeCutoff', 'drawLocked', 'byOrganizer', 'walkoversConfirmedAt', 'walkoversConfirmedBy']),
      } : null);
    }
    if (changed(previous, doc, ['withdrawalRequest'])) {
      const request = doc.withdrawalRequest;
      await putOne(ctx, 'registration_withdrawal_requests', 'registrationId', id, request?.status
        ? pick(request, ['status', 'reason', 'note', 'requestedBy', 'requestedAt', 'decidedBy', 'decidedAt', 'decisionNote']) : null);
    }
    if (changed(previous, doc, ['guests'])) {
      const rows = [];
      for (const [guestIndex, guest] of (doc.guests ?? []).entries()) {
        const guestTeamKey = guest.teamKey === undefined ? normalizeTeamKey(guest.teamName ?? '') : guest.teamKey;
        rows.push({
          guestIndex, ...pick(guest, GUEST_FIELDS), cityCode: await ensureCity(ctx, guest.cityCode),
          teamId: await teamId(ctx, guest.teamName, guestTeamKey),
        });
      }
      await syncRows(ctx, 'registration_guests', 'registrationId', id, rows, { key: ['guestIndex'] });
    }
  },
  async remove(ctx, ids) {
    await ctx.table('tournament_registrations').deleteMany({ _id: { $in: ids } }, { session: ctx.session });
    for (const [child, fk] of REGISTRATION_CHILDREN) await ctx.table(child).deleteMany({ [fk]: { $in: ids } }, { session: ctx.session });
  },
  removeAll: ctx => clearTables(ctx, 'tournament_registrations', REGISTRATION_CHILDREN.map(([child]) => child)),
};

const GUEST_DOCUMENT_ROOT = ['guestIndex', 'kind', 'fileId', 'uploadedAt', 'createdAt', 'updatedAt'];
export const guest_documents = {
  ...plainSpec('guest_documents', { renames: { entryId: 'registrationId' }, drop: ['tournamentId', 'contentType', 'size', 'originalName'] }),
  async rewrite(filter, ctx) {
    if (filter.tournamentId === undefined) return null;
    const categories = await categoryIdsOf(ctx, filter.tournamentId);
    if (!categories) return null;
    const entries = await ctx.table('tournament_registrations').distinct('_id', { categoryId: { $in: categories } }, { session: ctx.session });
    return { registrationId: { $in: entries } };
  },
  read: need => [
    { $addFields: { entryId: '$registrationId' } },
    ...(want(need, 'tournamentId') ? [
      lookup('tournament_registrations', 'registrationId', '_id', '__entry', [
        { $project: { categoryId: 1 } }, lookup('tournament_categories', 'categoryId', '_id', 'category', [{ $project: { tournamentId: 1 } }]),
      ]),
      { $addFields: { tournamentId: { $first: { $first: '$__entry.category.tournamentId' } } } }, ...unset('__entry'),
    ] : []),
    ...fileMeta('fileId', '__file'),
    ...unset('registrationId'),
  ],
  async write(ctx, doc, previous) {
    await ensureStoredFile(ctx, 'guest_documents', doc.fileId, pick(doc, ['contentType', 'size', 'originalName', 'uploadedAt']));
    await putRoot(ctx, 'guest_documents', { _id: doc._id, registrationId: doc.entryId, ...pick(doc, GUEST_DOCUMENT_ROOT) }, { insert: !previous });
  },
};
