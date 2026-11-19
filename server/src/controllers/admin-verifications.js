import { z } from 'zod';
import { fail } from '../utils/http.js';
import { id } from '../validators/common.js';
import {
  generateTournamentPlayerId, identityKey, isVerificationOverdue,
  VERIFICATION_REJECTION_REASONS, VERIFICATION_OVERDUE_HOURS,
} from '../services/verification.js';
import { ageOn } from '../services/age.js';
import { playerName } from '../../../shared/player-name.mjs';
import { recordActivity } from '../services/activity.js';
import {
  openDocumentStream, signedManagerDocumentToken, verifyManagerDocumentToken,
} from '../services/documents.js';
import { buildVerificationEmail, deliverTournamentEmail } from '../services/tournament-mail.js';

function addressText(address) {
  if (!address) return '';
  return [address.barangayName, address.cityName, address.provinceName, address.regionName].filter(Boolean).join(', ');
}

function verificationRow(user) {
  const profile = user.profile ?? {};
  return {
    id: String(user._id),
    email: user.email ?? '',
    firstName: profile.firstName ?? '',
    lastName: profile.lastName ?? '',
    middleName: profile.middleName ?? '',
    suffix: profile.suffix ?? '',
    name: playerName(profile) || user.email || 'Player',
    birthdate: profile.birthdate ?? null,
    age: ageOn(profile.birthdate),
    sex: profile.sex ?? '',
    address: addressText(profile.address),
    phone: profile.phone ?? '',
    team: profile.team ?? '',
    status: profile.verificationStatus ?? 'none',
    tournamentPlayerId: profile.tournamentPlayerId ?? '',
    identityKey: profile.identityKey ?? '',
    submittedAt: profile.verificationSubmittedAt ?? null,
    decidedAt: profile.verificationDecidedAt ?? null,
    reason: profile.verificationReason ?? '',
    reasonLabel: VERIFICATION_REJECTION_REASONS[profile.verificationReason] ?? '',
    note: profile.verificationNote ?? '',
    overdue: (profile.verificationStatus === 'pending') && isVerificationOverdue(profile.verificationSubmittedAt),
  };
}

async function notifyUser(models, userId, { title, message, link }) {
  await models.notifications.create({
    userId, type: 'tournament', channel: 'in_app', title, message,
    related: {}, actionUrl: link ?? '/player/tournaments',
    createdAt: new Date(),
  });
}

async function sendOverdueReminders(models, config, overdueUsers) {
  const pending = overdueUsers.filter(user => !user.profile?.verificationReminderSentAt);
  if (!pending.length) return 0;
  const admins = await models.users.find({ roles: 'superadmin', status: { $ne: 'deleted' } }).select('email').lean();
  const recipients = admins.map(admin => admin.email).filter(Boolean);
  if (!recipients.length) return 0;
  const oldest = pending.map(user => user.profile?.verificationSubmittedAt).filter(Boolean).sort()[0];
  const { subject, textContent } = buildVerificationEmail({
    kind: 'overdue_reminder',
    count: pending.length,
    oldestSubmittedAt: oldest,
    hours: VERIFICATION_OVERDUE_HOURS,
  });
  await Promise.all(recipients.map(to => deliverTournamentEmail(models, config, { to, subject, textContent })));
  await models.users.updateMany(
    { _id: { $in: pending.map(user => user._id) } },
    { $set: { 'profile.verificationReminderSentAt': new Date() } },
  );
  return pending.length;
}

/** Super Admin Tournament Player verification queue: oldest first, atomic decisions. */
export function createAdminVerificationController(models, connection, config) {
  return {
    listVerifications: async (req, res) => {
      const { status, page, limit } = z.object({
        status: z.enum(['pending', 'verified', 'rejected', 'all']).default('pending'),
        page: z.coerce.number().int().min(1).max(100000).default(1),
        limit: z.coerce.number().int().min(1).max(100).default(20),
      }).parse(req.query);
      const filter = status === 'all' ? {} : { 'profile.verificationStatus': status };
      if (status === 'pending') filter['profile.verificationSubmittedAt'] = { $ne: null };
      const [users, total] = await Promise.all([
        models.users.find(filter)
          .select('email profile')
          .sort({ 'profile.verificationSubmittedAt': 1, _id: 1 })
          .skip((page - 1) * limit).limit(limit).lean(),
        models.users.countDocuments(filter),
      ]);
      const rows = users.map(verificationRow);
      // Pending collisions: another pending record with the same identity key.
      let collisionsByKey = new Map();
      if (status === 'pending' || status === 'all') {
        const keys = [...new Set(users.map(user => user.profile?.identityKey).filter(Boolean))];
        if (keys.length) {
          const others = await models.users.find({
            'profile.verificationStatus': 'pending',
            'profile.identityKey': { $in: keys },
          }).select('profile').lean();
          for (const other of others) {
            const key = other.profile?.identityKey;
            if (!key) continue;
            if (!collisionsByKey.has(key)) collisionsByKey.set(key, []);
            collisionsByKey.get(key).push({
              id: String(other._id),
              name: playerName(other.profile),
              submittedAt: other.profile?.verificationSubmittedAt ?? null,
            });
          }
        }
      }
      const data = rows.map(row => ({
        ...row,
        pendingCollisions: (collisionsByKey.get(row.identityKey) ?? []).filter(item => item.id !== row.id),
      }));
      const overdueCount = data.filter(item => item.overdue).length;
      let remindersSent = 0;
      if (status === 'pending' || status === 'all') {
        const overdueUsers = users.filter(user =>
          (user.profile?.verificationStatus === 'pending') && isVerificationOverdue(user.profile?.verificationSubmittedAt));
        remindersSent = await sendOverdueReminders(models, config, overdueUsers);
      }
      res.json({ data, meta: { page, limit, total, overdueCount, remindersSent } });
    },

    decideVerification: async (req, res) => {
      const userId = id.parse(req.params.id);
      const action = req.input.action;
      const user = await models.users.findById(userId).select('email profile').lean();
      if (!user) fail(404, 'NOT_FOUND', 'Verification request not found');
      if ((user.profile?.verificationStatus ?? 'none') !== 'pending') {
        fail(409, 'CONFLICT', 'Only pending verification requests can be decided');
      }
      const now = new Date();
      if (action === 'approve') {
        const key = user.profile?.identityKey
          ?? identityKey({ firstName: user.profile?.firstName, lastName: user.profile?.lastName, birthdate: user.profile?.birthdate });
        if (!key) fail(422, 'VALIDATION_ERROR', 'This request has no usable name and birthdate');
        let tournamentPlayerId = null;
        for (let attempt = 0; attempt < 5 && !tournamentPlayerId; attempt += 1) {
          const candidate = generateTournamentPlayerId();
          if (!await models.users.exists({ 'profile.tournamentPlayerId': candidate })) tournamentPlayerId = candidate;
        }
        if (!tournamentPlayerId) fail(409, 'CONFLICT', 'Could not issue a unique Tournament Player ID; try again');
        try {
          const updated = await connection.transaction(async session => {
            const clash = await models.users.findOne({
              _id: { $ne: userId },
              'profile.verificationStatus': 'verified',
              'profile.identityKey': key,
            }).session(session).select('_id').lean();
            if (clash) fail(409, 'DUPLICATE_IDENTITY', 'Another verified player already has this name and birthdate. Reject this request as a possible duplicate.');
            const result = await models.users.findOneAndUpdate(
              { _id: userId, 'profile.verificationStatus': 'pending' },
              { $set: {
                'profile.verificationStatus': 'verified',
                'profile.tournamentPlayerId': tournamentPlayerId,
                'profile.identityKey': key,
                'profile.verificationDecidedAt': now,
                'profile.verificationDecidedBy': req.user._id,
                'profile.verificationReason': '',
                'profile.verificationNote': '',
              } },
              { new: true, session },
            );
            if (!result) fail(409, 'CONFLICT', 'This request was already decided; refresh and retry');
            return result;
          });
          const email = buildVerificationEmail({ kind: 'approved', name: playerName(updated.profile), tournamentPlayerId });
          await notifyUser(models, userId, { title: 'Tournament Player verified', message: `Your Tournament Player ID is ${tournamentPlayerId}. Continue your entry.`, link: '/player/tournaments' });
          await deliverTournamentEmail(models, config, { to: updated.email, ...email });
          recordActivity(models, {
            actorId: req.user._id, targetId: userId, targetType: 'verification',
            action: 'verification_approved', reason: `Approved with ${tournamentPlayerId}`,
          });
          return res.json({ data: verificationRow(updated.toObject ? updated.toObject() : updated) });
        } catch (error) {
          if (error?.code === 11000) fail(409, 'DUPLICATE_IDENTITY', 'Another verified player already has this name and birthdate. Reject this request as a possible duplicate.');
          throw error;
        }
      }
      const reason = req.input.reason ?? '';
      if (!VERIFICATION_REJECTION_REASONS[reason]) fail(422, 'VALIDATION_ERROR', 'Choose a valid rejection reason');
      const updated = await models.users.findOneAndUpdate(
        { _id: userId, 'profile.verificationStatus': 'pending' },
        { $set: {
          'profile.verificationStatus': 'rejected',
          'profile.verificationDecidedAt': now,
          'profile.verificationDecidedBy': req.user._id,
          'profile.verificationReason': reason,
          'profile.verificationNote': req.input.note ?? '',
        } },
        { new: true },
      );
      if (!updated) fail(409, 'CONFLICT', 'This request was already decided; refresh and retry');
      const email = buildVerificationEmail({
        kind: 'rejected', name: playerName(updated.profile),
        reasonLabel: VERIFICATION_REJECTION_REASONS[reason], note: req.input.note ?? '',
      });
      await notifyUser(models, userId, {
        title: 'Verification needs correction',
        message: `Your verification was rejected: ${VERIFICATION_REJECTION_REASONS[reason]}. You can correct it and resubmit.`,
        link: '/player/profile',
      });
      await deliverTournamentEmail(models, config, { to: updated.email, ...email });
      recordActivity(models, {
        actorId: req.user._id, targetId: userId, targetType: 'verification',
        action: 'verification_rejected', reason: `${VERIFICATION_REJECTION_REASONS[reason]}${req.input.note ? ` — ${req.input.note}` : ''}`,
      });
      res.json({ data: verificationRow(updated.toObject ? updated.toObject() : updated) });
    },

    listVerificationDocuments: async (req, res) => {
      const userId = id.parse(req.params.id);
      const user = await models.users.findById(userId).select('_id').lean();
      if (!user) fail(404, 'NOT_FOUND', 'Verification request not found');
      const documents = await models.player_documents.find({ userId }).sort({ kind: 1 }).lean();
      res.json({ data: documents.map(doc => ({
        id: String(doc._id), kind: doc.kind, contentType: doc.contentType,
        size: doc.size, originalName: doc.originalName ?? '', uploadedAt: doc.uploadedAt,
      })) });
    },

    verificationDocumentUrl: async (req, res) => {
      const userId = id.parse(req.params.id);
      const kind = z.enum(['valid_id', 'guardian_id', 'birth_certificate']).parse(req.params.kind);
      const document = await models.player_documents.findOne({ userId, kind }).lean();
      if (!document) fail(404, 'NOT_FOUND', 'Document not uploaded yet');
      const { token, expires } = signedManagerDocumentToken(config, { managerId: req.user._id, documentId: document._id });
      recordActivity(models, {
        actorId: req.user._id, targetId: userId, targetType: 'verification',
        action: 'document_viewed', reason: `${document.kind} link issued`,
      });
      res.json({ data: {
        url: `/api/admin/verifications/${userId}/documents/${document._id}/content?token=${encodeURIComponent(token)}`,
        expiresAt: new Date(expires * 1000),
      } });
    },

    verificationDocumentContent: async (req, res) => {
      const userId = id.parse(req.params.id);
      const document = await models.player_documents.findOne({ _id: id.parse(req.params.docId), userId }).lean();
      if (!document) fail(404, 'NOT_FOUND', 'Document not found for this request');
      if (!verifyManagerDocumentToken(config, { managerId: req.user._id, documentId: document._id, token: req.query.token })) {
        fail(403, 'FORBIDDEN', 'This document link is invalid or expired');
      }
      recordActivity(models, {
        actorId: req.user._id, targetId: userId, targetType: 'verification',
        action: 'document_viewed', reason: document.kind,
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
  };
}
