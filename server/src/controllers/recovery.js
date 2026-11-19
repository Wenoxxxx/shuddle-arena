import { fail, sameId } from '../utils/http.js';
import { id } from '../validators/common.js';
import { cleanProfileFields } from '../services/profile.js';
import { identityKey } from '../services/verification.js';
import { recoveryRequestView } from '../services/account-recovery.js';
import { storeRecoveryId, openRecoveryIdStream } from '../services/account-recovery.js';
import { signedManagerDocumentToken, verifyManagerDocumentToken } from '../services/documents.js';
import { recordActivity } from '../services/activity.js';

const MAX_PER_DAY = 3;

/** Requester-facing recovery: submit with a new account, track status, view own ID. */
export function createRecoveryController(models, connection, config) {
  return {
    submitRecovery: async (req, res) => {
      const since = new Date(Date.now() - 24 * 3600000);
      const recent = await models.account_recovery_requests.countDocuments({
        newEmail: req.user.email, createdAt: { $gte: since }, status: { $nin: ['cancelled'] },
      });
      if (recent >= MAX_PER_DAY) {
        fail(429, 'TOO_MANY_REQUESTS', 'You can submit up to 3 recovery requests per email per day');
      }
      if (!req.file) fail(422, 'VALIDATION_ERROR', 'Attach a photo of your valid ID');
      const { set: cleaned } = cleanProfileFields({
        firstName: req.input.firstName, lastName: req.input.lastName, middleName: req.input.middleName ?? '',
      });
      const birthdate = req.input.birthdate instanceof Date ? req.input.birthdate : new Date(req.input.birthdate);
      const key = identityKey({ firstName: cleaned.firstName ?? req.input.firstName, lastName: cleaned.lastName ?? req.input.lastName, birthdate });
      if (!key) fail(422, 'VALIDATION_ERROR', 'Enter your name and birthdate');
      const matched = await models.users.findOne({
        _id: { $ne: req.user._id },
        'profile.verificationStatus': 'verified',
        'profile.identityKey': key,
      }).select('_id').lean();
      const stored = await storeRecoveryId({ connection, file: req.file });
      const [created] = await models.account_recovery_requests.create([{
        requesterId: req.user._id,
        newEmail: req.user.email,
        firstName: cleaned.firstName ?? req.input.firstName,
        lastName: cleaned.lastName ?? req.input.lastName,
        middleName: cleaned.middleName ?? '',
        suffix: req.input.suffix ?? '',
        birthdate,
        note: req.input.note,
        idFileId: stored.fileId,
        idContentType: stored.contentType,
        idSize: stored.size,
        idOriginalName: stored.originalName,
        matchedUserId: matched?._id ?? null,
        status: 'pending',
        flagged: false,
      }]);
      recordActivity(models, {
        actorId: req.user._id, targetId: created._id, targetType: 'account_recovery',
        action: 'recovery_requested', reason: 'Account recovery requested',
      });
      res.status(201).json({ data: recoveryRequestView(created.toObject()) });
    },

    myRecoveryRequests: async (req, res) => {
      const rows = await models.account_recovery_requests.find({ requesterId: req.user._id })
        .sort({ createdAt: -1 }).limit(20).lean();
      res.json({ data: rows.map(recoveryRequestView) });
    },

    recoveryIdUrl: async (req, res) => {
      const request = await models.account_recovery_requests.findOne({
        _id: id.parse(req.params.id), requesterId: req.user._id,
      }).lean();
      if (!request) fail(404, 'NOT_FOUND', 'Recovery request not found');
      const { token, expires } = signedManagerDocumentToken(config, { managerId: req.user._id, documentId: request._id });
      recordActivity(models, {
        actorId: req.user._id, targetId: request._id, targetType: 'account_recovery',
        action: 'document_viewed', reason: 'own recovery ID link issued',
      });
      res.json({ data: {
        url: `/api/profile/recovery/${request._id}/id/content?token=${encodeURIComponent(token)}`,
        expiresAt: new Date(expires * 1000),
      } });
    },

    recoveryIdContent: async (req, res) => {
      const request = await models.account_recovery_requests.findOne({
        _id: id.parse(req.params.id), requesterId: req.user._id,
      }).lean();
      if (!request) fail(404, 'NOT_FOUND', 'Recovery request not found');
      if (!verifyManagerDocumentToken(config, { managerId: req.user._id, documentId: request._id, token: req.query.token })) {
        fail(403, 'FORBIDDEN', 'This document link is invalid or expired');
      }
      recordActivity(models, {
        actorId: req.user._id, targetId: request._id, targetType: 'account_recovery',
        action: 'document_viewed', reason: 'own recovery ID viewed',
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
  };
}

export function sameRequestOwner(request, viewer) {
  if (!request || !sameId(request.requesterId, viewer._id)) fail(404, 'NOT_FOUND', 'Recovery request not found');
}
