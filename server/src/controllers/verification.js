import { fail } from '../utils/http.js';
import { cleanProfileFields } from '../services/profile.js';
import { normalizeAddress } from '../services/psgc.js';
import { isUnder18 } from '../services/age.js';
import { identityKey, isVerificationOverdue, requiredChangeProofs, MAX_CHANGE_REQUESTS_PER_MONTH, VERIFICATION_REJECTION_REASONS } from '../services/verification.js';
import { resolveTeam } from '../services/teams.js';
import { recordActivity } from '../services/activity.js';

const REQUIRED_DOCS = ['valid_id', 'birth_certificate'];

function verificationView(user) {
  const profile = user.profile ?? {};
  return {
    status: profile.verificationStatus ?? 'none',
    tournamentPlayerId: profile.tournamentPlayerId ?? '',
    submittedAt: profile.verificationSubmittedAt ?? null,
    decidedAt: profile.verificationDecidedAt ?? null,
    reason: profile.verificationReason ?? '',
    reasonLabel: VERIFICATION_REJECTION_REASONS[profile.verificationReason] ?? '',
    note: profile.verificationNote ?? '',
    overdue: (profile.verificationStatus === 'pending') && isVerificationOverdue(profile.verificationSubmittedAt),
  };
}

/** Player-facing Tournament Player verification: submit once, read status. */
export function createVerificationController(models) {
  return {
    getVerification: async (req, res) => {
      res.json({ data: verificationView(req.user) });
    },

    submitVerification: async (req, res) => {
      const current = req.user.profile?.verificationStatus ?? 'none';
      if (current === 'verified') fail(409, 'ALREADY_VERIFIED', 'This account is already a verified Tournament Player');
      if (current === 'pending') fail(409, 'VERIFICATION_PENDING', 'Your verification is pending review. New entries are blocked until it is decided.');

      const input = req.input;
      const { set: cleaned } = cleanProfileFields({
        firstName: input.firstName, lastName: input.lastName, middleName: input.middleName ?? '', team: input.team ?? '', phone: input.phone,
      });
      const firstName = cleaned.firstName ?? '';
      const lastName = cleaned.lastName ?? '';
      const middleName = cleaned.middleName ?? '';
      const team = Object.hasOwn(cleaned, 'team') ? cleaned.team : (input.team ?? '').trim();
      const resolvedTeam = await resolveTeam(models, team);
      const phoneDigits = (cleaned.phone ?? String(input.phone).replace(/\D/g, ''));
      if (!firstName || !lastName) fail(422, 'VALIDATION_ERROR', 'Enter your first and last name as shown on your ID');
      if (phoneDigits.length < 7 || phoneDigits.length > 15) fail(422, 'VALIDATION_ERROR', 'Enter a reachable contact number');

      const birthdate = input.birthdate instanceof Date ? input.birthdate : new Date(input.birthdate);
      if (Number.isNaN(birthdate.getTime())) fail(422, 'VALIDATION_ERROR', 'Select a valid birthdate');
      const existingBirthdate = req.user.profile?.birthdate ? new Date(req.user.profile.birthdate) : null;
      if (existingBirthdate && !Number.isNaN(existingBirthdate.getTime())
        && existingBirthdate.toISOString().slice(0, 10) !== birthdate.toISOString().slice(0, 10)) {
        fail(409, 'BIRTHDATE_LOCKED', 'Birthdate cannot be changed. It is locked after verification review.');
      }
      const key = identityKey({ firstName, lastName, birthdate });
      if (!key) fail(422, 'VALIDATION_ERROR', 'Enter your name and birthdate');

      // Non-revealing duplicate check against verified players only; pending never reserves a name.
      const clash = await models.users.findOne({
        _id: { $ne: req.user._id },
        'profile.verificationStatus': 'verified',
        'profile.identityKey': key,
      }).select('_id').lean();
      if (clash) {
        fail(409, 'IDENTITY_TAKEN',
          'An account with this name and birthdate already exists. Log in to that account, reset its password, or open Settings > Recover account from a new signed-in account.');
      }

      const documents = await models.player_documents.find({ userId: req.user._id }).select('kind').lean();
      const kinds = new Set(documents.map(doc => doc.kind));
      const missing = REQUIRED_DOCS.filter(kind => !kinds.has(kind));
      if (isUnder18(birthdate) && !kinds.has('guardian_id')) missing.push('guardian_id');
      if (missing.length) {
        fail(422, 'MISSING_DOCUMENT',
          `Upload ${missing.join(', ')} on Profile > Documents before submitting verification.`);
      }

      const now = new Date();
      const updated = await models.users.findOneAndUpdate(
        {
          _id: req.user._id,
          $or: [
            { 'profile.verificationStatus': { $exists: false } },
            { 'profile.verificationStatus': { $in: ['none', 'rejected'] } },
          ],
        },
        { $set: {
          'profile.firstName': firstName,
          'profile.lastName': lastName,
          'profile.middleName': middleName,
          'profile.suffix': input.suffix ?? '',
          'profile.birthdate': birthdate,
          'profile.sex': input.sex,
          'profile.address': normalizeAddress(input.address),
          'profile.phone': phoneDigits,
          'profile.team': resolvedTeam.team,
          'profile.teamKey': resolvedTeam.teamKey,
          'profile.identityKey': key,
          'profile.verificationStatus': 'pending',
          'profile.verificationSubmittedAt': now,
          'profile.verificationReason': '',
          'profile.verificationNote': '',
          'profile.verificationReminderSentAt': null,
        } },
        { new: true },
      );
      if (!updated) fail(409, 'CONFLICT', 'Your verification changed; reload and try again');
      recordActivity(models, {
        actorId: req.user._id, targetId: req.user._id, targetType: 'verification',
        action: 'verification_submitted', reason: 'Tournament Player verification submitted',
      });
      res.status(201).json({ data: verificationView(updated) });
    },

    listMyChangeRequests: async (req, res) => {
      const rows = await models.verification_change_requests.find({ userId: req.user._id })
        .sort({ createdAt: -1 }).limit(20).lean();
      res.json({ data: rows.map(row => ({ ...row, id: String(row._id), overdue: row.status === 'pending' && isVerificationOverdue(row.createdAt) })) });
    },

    submitChangeRequest: async (req, res) => {
      if ((req.user.profile?.verificationStatus ?? 'none') !== 'verified') {
        fail(409, 'NOT_VERIFIED', 'Only verified Tournament Players can request a name or sex change');
      }
      const open = await models.verification_change_requests.findOne({ userId: req.user._id, status: 'pending' }).select('_id').lean();
      if (open) fail(409, 'REQUEST_PENDING', 'You already have a pending change request. New entries are blocked until it is decided.');
      const monthAgo = new Date(Date.now() - 30 * 86400000);
      const recent = await models.verification_change_requests.countDocuments({ userId: req.user._id, createdAt: { $gte: monthAgo } });
      if (recent >= MAX_CHANGE_REQUESTS_PER_MONTH) {
        fail(409, 'REQUEST_LIMIT', `You can make up to ${MAX_CHANGE_REQUESTS_PER_MONTH} change requests per month`);
      }
      const input = req.input;
      const { set: cleaned } = cleanProfileFields({
        firstName: input.requestedFirstName, lastName: input.requestedLastName, middleName: input.requestedMiddleName ?? '',
      });
      const requestedFirstName = cleaned.firstName ?? '';
      const requestedLastName = cleaned.lastName ?? '';
      const requestedMiddleName = cleaned.middleName ?? '';
      if (!requestedFirstName || !requestedLastName) fail(422, 'VALIDATION_ERROR', 'Enter the new first and last name');
      const current = req.user.profile ?? {};
      const nameChanged = requestedFirstName !== (current.firstName ?? '') || requestedLastName !== (current.lastName ?? '')
        || requestedMiddleName !== (current.middleName ?? '') || (input.requestedSuffix ?? '') !== (current.suffix ?? '');
      const sexChanged = input.requestedSex !== (current.sex ?? '');
      if (!nameChanged && !sexChanged) fail(422, 'VALIDATION_ERROR', 'Change at least your name or sex');
      const proofs = requiredChangeProofs(input.reason, nameChanged);
      if (proofs.length) {
        const documents = await models.player_documents.find({ userId: req.user._id }).select('kind').lean();
        const kinds = new Set(documents.map(doc => doc.kind));
        const missing = proofs.filter(kind => !kinds.has(kind));
        if (missing.length) {
          fail(422, 'MISSING_DOCUMENT', `Upload ${missing.join(', ')} on Profile > Documents before submitting this change request.`);
        }
      }
      const [created] = await models.verification_change_requests.create([{
        userId: req.user._id, status: 'pending', reason: input.reason,
        explanation: input.explanation ?? '',
        requestedFirstName, requestedLastName, requestedMiddleName,
        requestedSuffix: input.requestedSuffix ?? '', requestedSex: input.requestedSex,
        proofKinds: proofs,
      }]);
      recordActivity(models, {
        actorId: req.user._id, targetId: req.user._id, targetType: 'verification_change_request',
        action: 'change_request_submitted', reason: `${input.reason}: ${requestedFirstName} ${requestedLastName}`,
      });
      res.status(201).json({ data: { ...created.toObject(), id: String(created._id) } });
    },
  };
}
