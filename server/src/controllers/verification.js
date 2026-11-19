import { fail } from '../utils/http.js';
import { cleanProfileFields } from '../services/profile.js';
import { normalizeAddress } from '../services/psgc.js';
import { isUnder18 } from '../services/age.js';
import { identityKey, isVerificationOverdue, VERIFICATION_REJECTION_REASONS } from '../services/verification.js';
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
      const phoneDigits = (cleaned.phone ?? String(input.phone).replace(/\D/g, ''));
      if (!firstName || !lastName) fail(422, 'VALIDATION_ERROR', 'Enter your first and last name as shown on your ID');
      if (phoneDigits.length < 7 || phoneDigits.length > 15) fail(422, 'VALIDATION_ERROR', 'Enter a reachable contact number');

      const birthdate = input.birthdate instanceof Date ? input.birthdate : new Date(input.birthdate);
      if (Number.isNaN(birthdate.getTime())) fail(422, 'VALIDATION_ERROR', 'Select a valid birthdate');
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
          'An account with this name and birthdate already exists. Log in to that account, reset its password, or choose "I can\'t access my old account" from the login page.');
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
          'profile.team': team,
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
  };
}
