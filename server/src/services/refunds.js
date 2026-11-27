import { playerName } from '../../../shared/player-name.mjs';
// Manual tournament refunds. The manager records the refund (amount, reference,
// optional proof, note) or denies it. One decision only: the update is conditional
// on status "pending", so a second manager deciding at the same time gets 409 and
// any proof it uploaded is removed. Proofs live in a private GridFS bucket.

import mongoose from 'mongoose';
import { fail, isAdmin, sameId } from '../utils/http.js';
import { tournamentAccess } from '../middleware/authorization.js';
import { recordActivity } from './activity.js';
import { categoryLabel } from './results.js';
import { signedManagerDocumentToken, verifyManagerDocumentToken } from './documents.js';
import { buildNoticeEmail, deliverTournamentEmail, formatMoney } from './tournament-mail.js';
import { syncPaymentStatus } from './payments.js';

const BUCKET = 'refund_proofs';
const bucket = connection => new mongoose.mongo.GridFSBucket(connection.db, { bucketName: BUCKET });
const SOURCE_LABELS = {
  withdrawal: 'Player withdrawal',
  withdrawal_request: 'Approved withdrawal request',
  late_entry: 'Late entry left out of the draw',
  tournament_cancelled: 'Tournament cancelled',
  organizer_cancelled: 'Cancelled by organizer',
  category_cancelled: 'Category cancelled',
};
const displayName = user => playerName(user?.profile) || 'Player';

async function storeProof(connection, file) {
  const upload = bucket(connection).openUploadStream(file.originalname || 'refund-proof', { metadata: { source: 'tournament_refund' } });
  await new Promise((resolve, reject) => upload.end(file.buffer, error => error ? reject(error) : resolve()));
  return { fileId: upload.id, contentType: file.mimetype, size: file.size, originalName: file.originalname || '' };
}

const ENTRY_FIELDS = 'tournamentId categoryId playerIds entryCode';

/** Tournament refunds hold only registrationId; tournament, category, players and entry code come from the entry. */
export async function withEntries(models, rows, session) {
  const entries = await models.tournament_registrations.find({ _id: { $in: rows.map(row => row.registrationId) } })
    .select(ENTRY_FIELDS).session(session ?? null).lean();
  const byId = new Map(entries.map(entry => [String(entry._id), entry]));
  return rows.map(row => {
    const entry = byId.get(String(row.registrationId)) ?? {};
    return { ...row, tournamentId: entry.tournamentId, categoryId: entry.categoryId ?? null, playerIds: entry.playerIds ?? [], entryCode: entry.entryCode ?? '' };
  });
}

/** Filter for tournament refunds whose entry matches `entryFilter` (for example `{ tournamentId }`). */
export async function tournamentRefundFilter(models, entryFilter) {
  const ids = await models.tournament_registrations.find(entryFilter).distinct('_id');
  return { type: 'tournament', registrationId: { $in: ids } };
}

async function removeProof(connection, fileId) {
  if (!fileId) return;
  try { await bucket(connection).delete(fileId); } catch (error) { if (error?.code !== 'ENOENT') throw error; }
}

export function createRefundsService(models, connection, config, { now = () => new Date() } = {}) {
  async function scopeFor(user, tournamentId) {
    if (tournamentId) {
      await tournamentAccess(models, user, tournamentId);
      return { tournamentId: new mongoose.Types.ObjectId(String(tournamentId)) };
    }
    if (isAdmin(user)) return {};
    const links = await models.tournament_organizers.find({ userId: user._id, status: { $ne: 'revoked' } }).select('tournamentId').lean();
    return { tournamentId: { $in: links.map(link => link.tournamentId) } };
  }

  async function present(stored) {
    const rows = await withEntries(models, stored);
    const [users, categories, tournaments] = await Promise.all([
      models.users.find({ _id: { $in: rows.flatMap(row => [...row.playerIds, row.decidedBy].filter(Boolean)) } }).select('profile').lean(),
      models.tournament_categories.find({ _id: { $in: rows.map(row => row.categoryId).filter(Boolean) } }).lean(),
      models.tournaments.find({ _id: { $in: rows.map(row => row.tournamentId) } }).select('name payment').lean(),
    ]);
    const userById = new Map(users.map(user => [String(user._id), user]));
    return rows.map(row => {
      const tournament = tournaments.find(item => sameId(item._id, row.tournamentId));
      return {
        id: String(row._id), status: row.status, source: row.source, sourceLabel: SOURCE_LABELS[row.source] ?? row.source,
        entryCode: row.entryCode, registrationId: String(row.registrationId),
        names: row.playerIds.map(playerId => displayName(userById.get(String(playerId)))).join(' / '),
        category: categoryLabel(categories.find(item => sameId(item._id, row.categoryId)) ?? {}),
        tournament: tournament?.name ?? '', tournamentId: String(row.tournamentId),
        refundPolicyText: tournament?.payment?.refundPolicyText ?? '',
        amount: row.amount, currency: row.currency, reasonText: row.reason ?? '',
        refundedAmount: row.refundedAmount ?? null, reference: row.reference ?? '', note: row.note ?? '',
        decidedAt: row.decidedAt ?? null, decidedBy: row.decidedBy ? displayName(userById.get(String(row.decidedBy))) : null,
        hasProof: Boolean(row.proofFileId), createdAt: row.createdAt,
      };
    });
  }

  async function loadForManager(user, refundId) {
    const stored = await models.refunds.findOne({ _id: refundId, type: 'tournament' }).lean();
    if (!stored) fail(404, 'NOT_FOUND', 'Refund not found');
    const [refund] = await withEntries(models, [stored]);
    await tournamentAccess(models, user, refund.tournamentId);
    return refund;
  }

  return {
    list: async (user, query) => {
      const entryScope = await scopeFor(user, query.tournamentId);
      const scope = await tournamentRefundFilter(models, entryScope);
      const filter = { ...scope, ...(query.status ? { status: query.status } : {}) };
      if (query.q) {
        const pattern = new RegExp(query.q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
        Object.assign(filter, await tournamentRefundFilter(models, { ...entryScope, entryCode: pattern }));
      }
      const [rows, total, totals] = await Promise.all([
        models.refunds.find(filter).sort({ status: 1, createdAt: -1, _id: -1 })
          .skip((query.page - 1) * query.limit).limit(query.limit).lean(),
        models.refunds.countDocuments(filter),
        models.refunds.aggregate([
          { $match: scope },
          { $group: {
            _id: null,
            toRefund: { $sum: { $cond: [{ $eq: ['$status', 'pending'] }, '$amount', 0] } },
            refunded: { $sum: { $cond: [{ $eq: ['$status', 'refunded'] }, { $ifNull: ['$refundedAmount', 0] }, 0] } },
            pending: { $sum: { $cond: [{ $eq: ['$status', 'pending'] }, 1, 0] } },
            refundedCount: { $sum: { $cond: [{ $eq: ['$status', 'refunded'] }, 1, 0] } },
            denied: { $sum: { $cond: [{ $eq: ['$status', 'denied'] }, 1, 0] } },
          } },
        ]),
      ]);
      const sums = totals[0] ?? {};
      return {
        data: await present(rows),
        meta: {
          page: query.page, limit: query.limit, total,
          totals: {
            toRefund: Number(sums.toRefund ?? 0), refunded: Number(sums.refunded ?? 0),
            pending: sums.pending ?? 0, refundedCount: sums.refundedCount ?? 0, denied: sums.denied ?? 0,
          },
        },
      };
    },

    get: async (user, refundId) => (await present([await loadForManager(user, refundId)]))[0],

    decide: async (user, refundId, input, file) => {
      const refund = await loadForManager(user, refundId);
      if (refund.status !== 'pending') fail(409, 'CONFLICT', 'This refund was already decided and is read-only');
      if (input.decision === 'refunded' && Number(input.amount) > Number(refund.amount)) {
        fail(422, 'VALIDATION_ERROR', `The refund cannot exceed the entry fee (${formatMoney(refund.amount, refund.currency)})`);
      }
      const proof = file ? await storeProof(connection, file) : null;
      const at = now();
      let updated;
      try {
        updated = await connection.transaction(async session => {
          const decided = await models.refunds.findOneAndUpdate(
            { _id: refund._id, type: 'tournament', status: 'pending' },
            { $set: {
              status: input.decision, decidedBy: user._id, decidedAt: at, updatedAt: at,
              refundedAmount: input.decision === 'refunded' ? Number(input.amount) : null,
              reference: input.reference ?? '', note: input.note ?? '',
              ...(proof ? { proofFileId: proof.fileId, proofContentType: proof.contentType, proofSize: proof.size, proofOriginalName: proof.originalName } : {}),
            } },
            { new: true, runValidators: true, session },
          ).lean();
          if (!decided) fail(409, 'CONFLICT', 'Another manager already decided this refund');
          await models.tournament_registrations.updateOne(
            { _id: refund.registrationId },
            { $set: { refundStatus: input.decision === 'refunded' ? 'refunded' : 'refund_denied' } }, { session },
          );
          if (input.decision === 'refunded' && refund.paymentId) {
            const full = Number(input.amount) >= Number(refund.amount);
            await models.payments.updateOne({ _id: refund.paymentId }, { $set: { status: full ? 'refunded' : 'partially_refunded' } }, { session });
          }
          await syncPaymentStatus(models, { registrationId: refund.registrationId }, session);
          const tournament = await models.tournaments.findById(refund.tournamentId).select('name').session(session).lean();
          await models.notifications.create([...new Set(refund.playerIds.map(String))].map(userId => ({
            userId, type: 'payment', channel: 'in_app',
            title: input.decision === 'refunded' ? 'Refund recorded' : 'Refund denied',
            message: input.decision === 'refunded'
              ? `${tournament.name}: ${formatMoney(input.amount, refund.currency)} was refunded for ${refund.entryCode}${input.reference ? ` (ref. ${input.reference})` : ''}.`
              : `${tournament.name}: the refund for ${refund.entryCode} was denied under the refund policy.${input.note ? ` Note: ${input.note}` : ''}`,
            related: { tournamentId: refund.tournamentId, registrationId: refund.registrationId },
            actionUrl: '/player/entries',
          })), { session, ordered: true });
          await models.admin_audit.create([{
            actorId: user._id, targetId: refund._id, targetType: 'refund',
            action: input.decision === 'refunded' ? 'refund_recorded' : 'refund_denied',
            reason: input.note || (input.decision === 'refunded' ? 'Refund recorded' : 'Refund denied'),
            before: JSON.stringify({ status: 'pending' }),
            after: JSON.stringify({ status: input.decision, refundedAmount: decided.refundedAmount, reference: decided.reference, proof: Boolean(proof) }),
            createdAt: at,
          }], { session });
          return decided;
        });
      } catch (error) {
        if (proof) await removeProof(connection, proof.fileId).catch(() => {});
        throw error;
      }
      const [tournament, category, users] = await Promise.all([
        models.tournaments.findById(refund.tournamentId).select('name contactPerson').lean(),
        refund.categoryId ? models.tournament_categories.findById(refund.categoryId).lean() : null,
        models.users.find({ _id: { $in: refund.playerIds } }).select('email profile').lean(),
      ]);
      const entry = await models.tournament_registrations.findById(refund.registrationId).select('teamName').lean();
      const mail = buildNoticeEmail({
        subject: `${input.decision === 'refunded' ? 'Refund recorded' : 'Refund denied'} (${refund.entryCode})`,
        intro: input.decision === 'refunded' ? 'The organizer recorded your refund.' : 'The organizer denied the refund under the tournament refund policy.',
        tournamentName: tournament.name, entryCode: refund.entryCode, playerNames: users.map(displayName).join(' & '),
        category, teamName: entry?.teamName,
        details: input.decision === 'refunded'
          ? [`Amount refunded: ${formatMoney(input.amount, refund.currency)}`, input.reference ? `Reference: ${input.reference}` : null]
          : [], note: input.note, contactPerson: tournament.contactPerson ?? {},
      });
      for (const to of [...new Set(users.map(user => user.email).filter(Boolean))]) {
        await deliverTournamentEmail(models, config, { to, subject: mail.subject, textContent: mail.textContent }).catch(() => {});
      }
      return (await present([updated]))[0];
    },

    proofUrl: async (user, refundId) => {
      const refund = await loadForManager(user, refundId);
      if (!refund.proofFileId) fail(404, 'NOT_FOUND', 'Refund proof not found');
      const { token, expires } = signedManagerDocumentToken(config, { managerId: user._id, documentId: refund._id });
      return { url: `/api/organizer/refunds/${refund._id}/proof/content?token=${encodeURIComponent(token)}`, expiresAt: new Date(expires * 1000) };
    },

    proofStream: async (user, refundId, token) => {
      const refund = await loadForManager(user, refundId);
      if (!refund.proofFileId) fail(404, 'NOT_FOUND', 'Refund proof not found');
      if (!verifyManagerDocumentToken(config, { managerId: user._id, documentId: refund._id, token })) {
        fail(403, 'FORBIDDEN', 'This proof link is invalid or expired');
      }
      recordActivity(models, {
        actorId: user._id, targetId: refund._id, targetType: 'refund', action: 'refund_proof_viewed', reason: `Entry ${refund.entryCode}`,
      });
      return { refund, stream: bucket(connection).openDownloadStream(refund.proofFileId) };
    },
  };
}
