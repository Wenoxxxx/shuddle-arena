import { z } from 'zod';
import { fail } from '../utils/http.js';
import { id } from '../validators/common.js';
import {
  generateTournamentPlayerId, identityKey, isVerificationOverdue,
  CHANGE_DECISION_REASONS,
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
  const admins = await models.users.find({ roles: 'staff', status: { $ne: 'deleted' } }).select('email').lean();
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

/** Staff Tournament Player verification queue: oldest first, atomic decisions. */
export function createAdminVerificationController(models, connection, config) {
  return {
    listVerifications: async (req, res) => {
      const { status, page, limit } = z.object({
        status: z.enum(['pending', 'verified', 'rejected', 'all']).default('pending'),
        page: z.coerce.number().int().min(1).max(100000).default(1),
        limit: z.coerce.number().int().min(1).max(100).default(20),
      }).parse(req.query);
      const filter = { status: { $ne: 'deleted' }, ...(status !== 'all' && { 'profile.verificationStatus': status }) };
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
            status: { $ne: 'deleted' },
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
                'profile.idStatus': 'verified',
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
      const kind = z.enum(['valid_id', 'guardian_id', 'birth_certificate', 'marriage_certificate', 'court_order', 'corrected_birth_certificate', 'new_valid_id']).parse(req.params.kind);
      const document = await models.player_documents.findOne({ userId, kind }).lean();
      if (!document) fail(404, 'NOT_FOUND', 'Document not uploaded yet');
      const { token, expires } = signedManagerDocumentToken(config, { managerId: req.user._id, documentId: document._id });
      recordActivity(models, {
        actorId: req.user._id, targetId: userId, targetType: 'verification',
        action: 'document_viewed', reason: `${document.kind} link issued`,
      });
      res.json({ data: {
        url: `/api/staff/verifications/${userId}/documents/${document._id}/content?token=${encodeURIComponent(token)}`,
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

    listChangeRequests: async (req, res) => {
      const { status, page, limit } = z.object({
        status: z.enum(['pending', 'approved', 'rejected', 'all']).default('pending'),
        page: z.coerce.number().int().min(1).max(100000).default(1),
        limit: z.coerce.number().int().min(1).max(100).default(20),
      }).parse(req.query);
      const filter = status === 'all' ? {} : { status };
      const [rows, total] = await Promise.all([
        models.verification_change_requests.find(filter).sort({ createdAt: 1, _id: 1 })
          .skip((page - 1) * limit).limit(limit).lean(),
        models.verification_change_requests.countDocuments(filter),
      ]);
      const userIds = [...new Set(rows.map(row => String(row.userId)))];
      const users = userIds.length
        ? await models.users.find({ _id: { $in: userIds } }).select('email profile').lean()
        : [];
      const userById = new Map(users.map(user => [String(user._id), user]));
      const data = rows.map(row => {
        const user = userById.get(String(row.userId));
        const profile = user?.profile ?? {};
        return {
          ...row, id: String(row._id),
          email: user?.email ?? '',
          current: {
            firstName: profile.firstName ?? '', lastName: profile.lastName ?? '',
            middleName: profile.middleName ?? '', suffix: profile.suffix ?? '', sex: profile.sex ?? '',
            birthdate: profile.birthdate ?? null, tournamentPlayerId: profile.tournamentPlayerId ?? '',
          },
          overdue: row.status === 'pending' && isVerificationOverdue(row.createdAt),
        };
      });
      res.json({ data, meta: { page, limit, total, overdueCount: data.filter(item => item.overdue).length } });
    },

    decideChangeRequest: async (req, res) => {
      const requestId = id.parse(req.params.id);
      const change = await models.verification_change_requests.findById(requestId).lean();
      if (!change) fail(404, 'NOT_FOUND', 'Change request not found');
      if (change.status !== 'pending') fail(409, 'CONFLICT', 'Only pending change requests can be decided');
      const user = await models.users.findById(change.userId).select('email profile').lean();
      if (!user) fail(404, 'NOT_FOUND', 'Player not found');
      if ((user.profile?.verificationStatus ?? 'none') !== 'verified') {
        fail(409, 'CONFLICT', 'Only verified Tournament Players can have change requests decided');
      }
      if (req.input.action === 'reject') {
        const reason = req.input.reason ?? '';
        if (!CHANGE_DECISION_REASONS[reason]) fail(422, 'VALIDATION_ERROR', 'Choose a valid rejection reason');
        const updated = await models.verification_change_requests.findOneAndUpdate(
          { _id: requestId, status: 'pending' },
          { $set: { status: 'rejected', decidedBy: req.user._id, decidedAt: new Date(), decisionReason: reason, decisionNote: req.input.note ?? '' } },
          { new: true },
        ).lean();
        if (!updated) fail(409, 'CONFLICT', 'This request was already decided; refresh and retry');
        recordActivity(models, {
          actorId: req.user._id, targetId: user._id, targetType: 'verification_change_request',
          action: 'change_request_rejected', reason: `${reason}${req.input.note ? ` — ${req.input.note}` : ''}`,
        });
        const email = buildVerificationEmail({ kind: 'change_rejected', name: playerName(user.profile), reasonLabel: CHANGE_DECISION_REASONS[reason], note: req.input.note ?? '' });
        await deliverTournamentEmail(models, config, { to: user.email, ...email });
        await models.notifications.create({
          userId: user._id, type: 'tournament', channel: 'in_app',
          title: 'Change request rejected', message: `Your name/sex change request was rejected: ${CHANGE_DECISION_REASONS[reason]}.`,
          related: {}, actionUrl: '/player/profile', createdAt: new Date(),
        });
        return res.json({ data: { ...updated, id: String(updated._id) } });
      }
      // Approve: atomic duplicate check, apply values, swap changed identity documents, archive old ones.
      const newKey = identityKey({
        firstName: change.requestedFirstName, lastName: change.requestedLastName,
        birthdate: user.profile?.birthdate,
      });
      if (!newKey) fail(422, 'VALIDATION_ERROR', 'This request has no usable name and birthdate');
      try {
        const result = await connection.transaction(async session => {
          const clash = await models.users.findOne({
            _id: { $ne: user._id },
            'profile.verificationStatus': 'verified',
            'profile.identityKey': newKey,
          }).session(session).select('_id').lean();
          if (clash) fail(409, 'DUPLICATE_IDENTITY', 'Another verified player already has this name and birthdate. Reject this request as a possible duplicate.');
          const target = await models.verification_change_requests.findOne({ _id: requestId, status: 'pending' }).session(session);
          if (!target) fail(409, 'CONFLICT', 'This request was already decided; refresh and retry');
          const before = {
            firstName: user.profile?.firstName ?? '', lastName: user.profile?.lastName ?? '',
            middleName: user.profile?.middleName ?? '', suffix: user.profile?.suffix ?? '', sex: user.profile?.sex ?? '',
          };
          const middleInitial = String(change.requestedMiddleName ?? '').match(/[A-Za-z]/)?.[0]?.toUpperCase() ?? '';
          await models.users.updateOne({ _id: user._id }, { $set: {
            'profile.firstName': change.requestedFirstName,
            'profile.lastName': change.requestedLastName,
            'profile.middleName': change.requestedMiddleName ?? '',
            'profile.middleInitial': middleInitial,
            'profile.suffix': change.requestedSuffix ?? '',
            'profile.sex': change.requestedSex,
            'profile.identityKey': newKey,
          } }, { session });
          // Swap changed identity documents: new_valid_id -> valid_id, corrected_birth_certificate -> birth_certificate.
          const archivedDocuments = [];
          const swaps = [['new_valid_id', 'valid_id'], ['corrected_birth_certificate', 'birth_certificate']];
          const proofs = await models.player_documents.find({ userId: user._id }).session(session).lean();
          const proofByKind = new Map(proofs.map(doc => [doc.kind, doc]));
          const wantBirthCertSwap = change.reason === 'correction';
          for (const [proofKind, identityKind] of swaps) {
            if (proofKind === 'corrected_birth_certificate' && !wantBirthCertSwap) continue;
            const proof = proofByKind.get(proofKind);
            if (!proof) continue;
            const current = proofByKind.get(identityKind);
            if (current) {
              archivedDocuments.push({
                kind: identityKind, fileId: current.fileId, contentType: current.contentType,
                size: current.size, originalName: current.originalName ?? '', uploadedAt: current.uploadedAt ?? new Date(), archivedAt: new Date(),
              });
              await models.player_documents.deleteOne({ _id: current._id }).session(session);
            }
            await models.player_documents.updateOne({ _id: proof._id }, { $set: { kind: identityKind } }).session(session);
          }
          target.status = 'approved';
          target.decidedBy = req.user._id;
          target.decidedAt = new Date();
          target.decisionReason = '';
          target.decisionNote = req.input.note ?? '';
          target.archivedDocuments = archivedDocuments;
          await target.save({ session });
          await models.admin_audit.create([{
            actorId: req.user._id, targetId: user._id, targetType: 'verification_change_request',
            action: 'change_request_approved', reason: `${change.reason} approved`,
            before: JSON.stringify(before),
            after: JSON.stringify({
              firstName: change.requestedFirstName, lastName: change.requestedLastName,
              middleName: change.requestedMiddleName ?? '', suffix: change.requestedSuffix ?? '', sex: change.requestedSex,
            }),
          }], { session });
          return { archived: archivedDocuments.length };
        });
        recordActivity(models, {
          actorId: req.user._id, targetId: user._id, targetType: 'verification_change_request',
          action: 'change_request_approved', reason: `${change.reason} approved`,
        });
        const email = buildVerificationEmail({ kind: 'change_approved', name: playerName({ ...user.profile, firstName: change.requestedFirstName, lastName: change.requestedLastName }) });
        await deliverTournamentEmail(models, config, { to: user.email, ...email });
        await models.notifications.create({
          userId: user._id, type: 'tournament', channel: 'in_app',
          title: 'Change request approved', message: 'Your name/sex change was approved and applied everywhere, including past results.',
          related: {}, actionUrl: '/player/profile', createdAt: new Date(),
        });
        const refreshed = await models.verification_change_requests.findById(requestId).lean();
        return res.json({ data: { ...refreshed, id: String(refreshed._id), archived: result.archived } });
      } catch (error) {
        if (error?.code === 11000) fail(409, 'DUPLICATE_IDENTITY', 'Another verified player already has this name and birthdate. Reject this request as a possible duplicate.');
        throw error;
      }
    },
  };
}
