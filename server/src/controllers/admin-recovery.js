import { z } from 'zod';
import { fail } from '../utils/http.js';
import { id } from '../validators/common.js';
import {
  recoveryRequestView, notifySuperadmins, runRecoveryJobs, sendObjectionNotice,
  verifyObjectionToken, RECOVERY_DECISION_REASONS, RECOVERY_HOLD_HOURS,
} from '../services/account-recovery.js';
import { openRecoveryIdStream } from '../services/account-recovery.js';
import {
  openDocumentStream, signedManagerDocumentToken, verifyManagerDocumentToken,
} from '../services/documents.js';
import { deliverTournamentEmail } from '../services/tournament-mail.js';
import { recordActivity } from '../services/activity.js';

function addressText(address) {
  if (!address) return '';
  return [address.barangayName, address.cityName, address.provinceName, address.regionName].filter(Boolean).join(', ');
}

async function oldAccountSummary(models, userId) {
  if (!userId) return null;
  const user = await models.users.findById(userId)
    .select('email profile roles status createdAt').lean();
  if (!user) return null;
  const profile = user.profile ?? {};
  return {
    id: String(user._id),
    email: user.email ?? '',
    name: [profile.firstName, profile.lastName].filter(Boolean).join(' ') || user.email || 'Player',
    birthdate: profile.birthdate ?? null,
    sex: profile.sex ?? '',
    address: addressText(profile.address),
    team: profile.team ?? '',
    status: user.status,
    roles: user.roles ?? [],
    createdAt: user.createdAt ?? null,
  };
}

/** Super Admin account-recovery review: compare the new ID against the old account's stored documents. */
export function createAdminRecoveryController(models, connection, config) {
  return {
    listRecoveryRequests: async (req, res) => {
      const applied = await runRecoveryJobs({ models, connection, config });
      const { status, page, limit } = z.object({
        status: z.enum(['pending', 'approved_hold', 'applied', 'declined', 'objected', 'cancelled', 'all']).default('pending'),
        page: z.coerce.number().int().min(1).max(100000).default(1),
        limit: z.coerce.number().int().min(1).max(100).default(20),
      }).parse(req.query);
      const filter = status === 'all' ? {} : { status };
      const [rows, total] = await Promise.all([
        models.account_recovery_requests.find(filter).sort({ createdAt: 1, _id: 1 })
          .skip((page - 1) * limit).limit(limit).lean(),
        models.account_recovery_requests.countDocuments(filter),
      ]);
      const data = [];
      for (const row of rows) {
        const oldAccount = await oldAccountSummary(models, row.matchedUserId);
        const oldDocs = row.matchedUserId ? await models.player_documents.find({ userId: row.matchedUserId })
          .select('kind contentType size originalName uploadedAt').sort({ kind: 1 }).lean() : [];
        data.push({
          ...recoveryRequestView(row),
          requesterEmail: row.newEmail ?? '',
          oldAccount,
          oldDocuments: oldDocs.map(document => ({
            id: String(document._id), kind: document.kind, contentType: document.contentType,
            size: document.size, originalName: document.originalName ?? '', uploadedAt: document.uploadedAt,
          })),
          newIdDocument: {
            kind: 'valid_id', contentType: row.idContentType, size: row.idSize,
            originalName: row.idOriginalName ?? '', uploadedAt: row.createdAt,
          },
        });
      }
      res.json({ data, meta: { page, limit, total, holdsApplied: applied.applied } });
    },

    decideRecoveryRequest: async (req, res) => {
      const request = await models.account_recovery_requests.findById(id.parse(req.params.id));
      if (!request) fail(404, 'NOT_FOUND', 'Recovery request not found');
      if (!['pending'].includes(request.status)) fail(409, 'CONFLICT', 'Only pending requests can be decided');
      const action = req.input.action;
      const now = new Date();
      if (action === 'decline') {
        const reason = req.input.reason ?? 'other';
        if (!RECOVERY_DECISION_REASONS[reason]) fail(422, 'VALIDATION_ERROR', 'Choose a valid decline reason');
        request.status = 'declined';
        request.decidedBy = req.user._id;
        request.decidedAt = now;
        request.decisionReason = reason;
        request.decisionNote = req.input.note ?? '';
        await request.save();
        recordActivity(models, {
          actorId: req.user._id, targetId: request._id, targetType: 'account_recovery',
          action: 'recovery_declined', reason: `${RECOVERY_DECISION_REASONS[reason]}${req.input.note ? ` — ${req.input.note}` : ''}`,
        });
        await deliverTournamentEmail(models, config, {
          to: request.newEmail,
          subject: 'Account recovery declined',
          textContent: [
            `Your account recovery request was declined.`,
            `Reason: ${RECOVERY_DECISION_REASONS[reason]}`,
            req.input.note ? `Note from the reviewer: ${req.input.note}` : '',
            `If your details were wrong, correct them and submit a new request.`,
          ].filter(Boolean).join('\n'),
        });
        await models.notifications.create({
          userId: request.requesterId, type: 'system', channel: 'in_app',
          title: 'Account recovery declined', message: `Your recovery request was declined: ${RECOVERY_DECISION_REASONS[reason]}.`,
          related: {}, actionUrl: '/player/profile', createdAt: now,
        });
        return res.json({ data: recoveryRequestView(request.toObject()) });
      }
      if (!request.matchedUserId) {
        fail(422, 'VALIDATION_ERROR', 'No verified account matches this name and birthdate; decline with a reason instead');
      }
      const oldUser = await models.users.findById(request.matchedUserId).select('email').lean();
      if (!oldUser) fail(404, 'NOT_FOUND', 'Old account not found');
      request.status = 'approved_hold';
      request.decidedBy = req.user._id;
      request.decidedAt = now;
      request.decisionReason = '';
      request.decisionNote = req.input.note ?? '';
      request.holdUntil = new Date(now.getTime() + RECOVERY_HOLD_HOURS * 3600000);
      await request.save();
      recordActivity(models, {
        actorId: req.user._id, targetId: request._id, targetType: 'account_recovery',
        action: 'recovery_approved', reason: `Approved with a ${RECOVERY_HOLD_HOURS}-hour hold`,
      });
      await sendObjectionNotice({ models, config, request: request.toObject(), oldEmail: oldUser.email });
      await models.notifications.create({
        userId: request.requesterId, type: 'system', channel: 'in_app',
        title: 'Account recovery approved', message: `Your recovery request was approved. The transfer completes after a ${RECOVERY_HOLD_HOURS}-hour hold.`,
        related: {}, actionUrl: '/player/profile', createdAt: now,
      });
      res.json({ data: recoveryRequestView(request.toObject()) });
    },

    recoveryIdUrl: async (req, res) => {
      const request = await models.account_recovery_requests.findById(id.parse(req.params.id)).lean();
      if (!request) fail(404, 'NOT_FOUND', 'Recovery request not found');
      const { token, expires } = signedManagerDocumentToken(config, { managerId: req.user._id, documentId: request._id });
      recordActivity(models, {
        actorId: req.user._id, targetId: request._id, targetType: 'account_recovery',
        action: 'document_viewed', reason: 'recovery ID link issued',
      });
      res.json({ data: {
        url: `/api/admin/recovery-requests/${request._id}/id/content?token=${encodeURIComponent(token)}`,
        expiresAt: new Date(expires * 1000),
      } });
    },

    recoveryIdContent: async (req, res) => {
      const request = await models.account_recovery_requests.findById(id.parse(req.params.id)).lean();
      if (!request) fail(404, 'NOT_FOUND', 'Recovery request not found');
      if (!verifyManagerDocumentToken(config, { managerId: req.user._id, documentId: request._id, token: req.query.token })) {
        fail(403, 'FORBIDDEN', 'This document link is invalid or expired');
      }
      recordActivity(models, {
        actorId: req.user._id, targetId: request._id, targetType: 'account_recovery',
        action: 'document_viewed', reason: 'recovery ID viewed',
      });
      res.set({
        'Content-Type': request.idContentType,
        'Content-Disposition': `inline; filename="${String(request.idOriginalName || 'valid_id').replace(/["\r\n]/g, '')}"`,
        'Cache-Control': 'private, no-store',
      });
      openRecoveryIdStream(connection, request.idFileId).on('error', () => {
        if (!res.headersSent) res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Document file not found' } });
        else res.destroy();
      }).pipe(res);
    },

    oldDocumentUrl: async (req, res) => {
      const request = await models.account_recovery_requests.findById(id.parse(req.params.id)).lean();
      if (!request?.matchedUserId) fail(404, 'NOT_FOUND', 'Recovery request or old account not found');
      const kind = z.enum(['valid_id', 'guardian_id', 'birth_certificate']).parse(req.params.kind);
      const document = await models.player_documents.findOne({ userId: request.matchedUserId, kind }).lean();
      if (!document) fail(404, 'NOT_FOUND', 'Document not uploaded yet');
      const { token, expires } = signedManagerDocumentToken(config, { managerId: req.user._id, documentId: document._id });
      recordActivity(models, {
        actorId: req.user._id, targetId: request._id, targetType: 'account_recovery',
        action: 'document_viewed', reason: `old ${kind} link issued`,
      });
      res.json({ data: {
        url: `/api/admin/recovery-requests/${request._id}/old-documents/${document._id}/content?token=${encodeURIComponent(token)}`,
        expiresAt: new Date(expires * 1000),
      } });
    },

    oldDocumentContent: async (req, res) => {
      const request = await models.account_recovery_requests.findById(id.parse(req.params.id)).lean();
      if (!request?.matchedUserId) fail(404, 'NOT_FOUND', 'Recovery request or old account not found');
      const document = await models.player_documents.findOne({ _id: id.parse(req.params.docId), userId: request.matchedUserId }).lean();
      if (!document) fail(404, 'NOT_FOUND', 'Document not found');
      if (!verifyManagerDocumentToken(config, { managerId: req.user._id, documentId: document._id, token: req.query.token })) {
        fail(403, 'FORBIDDEN', 'This document link is invalid or expired');
      }
      recordActivity(models, {
        actorId: req.user._id, targetId: request._id, targetType: 'account_recovery',
        action: 'document_viewed', reason: `old ${document.kind} viewed`,
      });
      res.set({
        'Content-Type': document.contentType,
        'Content-Disposition': `inline; filename="${String(document.originalName || document.kind).replace(/["\r\n]/g, '')}"`,
        'Cache-Control': 'private, no-store',
      });
      openDocumentStream(connection, document.fileId).on('error', () => {
        if (!res.headersSent) res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Document file not found' } });
        else res.destroy();
      }).pipe(res);
    },

    /** Logged-out objection from the old-email holder: cancels the transfer and flags it. */
    objectToRecovery: async (req, res) => {
      const request = await models.account_recovery_requests.findById(id.parse(req.params.id));
      if (!request) fail(404, 'NOT_FOUND', 'Recovery request not found');
      if (request.status !== 'approved_hold') fail(409, 'CONFLICT', 'This request is no longer awaiting transfer');
      const oldUser = await models.users.findById(request.matchedUserId).select('email').lean();
      if (!oldUser) fail(404, 'NOT_FOUND', 'Old account not found');
      if (!verifyObjectionToken(config, {
        requestId: String(request._id), oldEmail: oldUser.email, holdUntil: request.holdUntil, token: req.query.token,
      })) {
        fail(403, 'FORBIDDEN', 'This objection link is invalid or expired');
      }
      request.status = 'objected';
      request.flagged = true;
      request.decisionNote = [request.decisionNote, 'Objected by the old-email holder'].filter(Boolean).join(' — ');
      await request.save();
      recordActivity(models, {
        actorId: null, targetId: request._id, targetType: 'account_recovery',
        action: 'recovery_objected', reason: 'Old-email holder objected; transfer cancelled and flagged',
      });
      await notifySuperadmins(models, {
        title: 'Recovery objected', message: `The old-email holder objected to a recovery transfer. It was cancelled and flagged for review.`,
      });
      res.json({ data: { id: String(request._id), status: 'objected', flagged: true } });
    },
  };
}
