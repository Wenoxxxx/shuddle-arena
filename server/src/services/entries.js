import { playerName } from '../../../shared/player-name.mjs';
import { randomInt } from 'node:crypto';
import { fail } from '../utils/http.js';
import { ageEligibility, isUnder18 } from './age.js';

/** README 6.1: an entry holds a slot only after approval. */
export const SLOT_STATUSES = ['active', 'approved', 'payment_submitted', 'confirmed'];
export const LIVE_ENTRY_STATUSES = [
  'pending', 'confirmed', 'waitlisted', 'submitted', 'pending_partner',
  'under_review', 'approved', 'payment_submitted', 'active',
];
export const CANCELLABLE_STATUSES = ['submitted', 'pending_partner', 'under_review', 'approved'];

export const REJECTION_REASONS = {
  id_unclear: 'ID unclear or does not match the name',
  guardian_id_missing: 'Guardian ID missing (under 18)',
  birth_certificate_invalid: 'Birth certificate missing or invalid (age categories)',
  category_limit: 'Exceeds the per-player category limit',
  level_too_high: 'Level too high',
  previous_winner: 'Previous winner with the same partner at the same level',
  category_full: 'Category full or registration closed',
  partner_not_confirmed: 'Partner not confirmed',
  incomplete_or_duplicate: 'Incomplete information, or duplicate entry',
  other: 'Other',
};

export const DOCUMENT_REJECTION_REASONS = ['id_unclear', 'guardian_id_missing', 'birth_certificate_invalid'];

const ENTRY_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateEntryCode() {
  let suffix = '';
  for (let index = 0; index < 6; index += 1) {
    suffix += ENTRY_CODE_ALPHABET[randomInt(ENTRY_CODE_ALPHABET.length)];
  }
  return `ENT-${suffix}`;
}

export function registrationWindow(tournament, now = new Date()) {
  if (tournament.status !== 'open') return 'Registration is not open for this tournament';
  if (!tournament.registrationOpensAt || !tournament.registrationClosesAt) {
    return 'Registration dates are not configured for this tournament';
  }
  if (now < new Date(tournament.registrationOpensAt)) return 'Registration has not opened yet';
  if (now > new Date(tournament.registrationClosesAt)) return 'Registration has closed';
  return null;
}

export function slotCount(models, categoryId, session) {
  const query = models.tournament_registrations.countDocuments({ categoryId, status: { $in: SLOT_STATUSES } });
  return session ? query.session(session) : query;
}

const displayName = player => playerName(player.profile) || 'This player';

/** Profile fields every entrant must have on file before an entry is accepted (FR 3.1). */
export function requiredProfileBlock(players) {
  for (const player of players) {
    if (!player.profile?.birthdate) return `${displayName(player)} needs a birthdate on their profile before entering`;
    if (!player.profile?.sex) return `${displayName(player)} needs a sex on their profile before entering`;
    const address = player.profile?.address;
    if (!address?.regionCode || !address?.provinceCode || !address?.cityCode || !address?.barangayCode) {
      return `${displayName(player)} needs a complete address (region, province, city, barangay) on their profile before entering`;
    }
  }
  return null;
}

export function sexBlock(category, players) {
  if (category.gender === 'mixed') {
    if (category.type !== 'doubles') return null;
    const sexes = players.map(player => player.profile?.sex);
    if (sexes.some(sex => !sex)) return 'Both players need a sex on their profile before entering mixed doubles';
    if (!sexes.includes('male') || !sexes.includes('female')) {
      return 'Mixed doubles requires one male and one female player';
    }
    return null;
  }
  const required = category.gender === 'mens' ? 'male' : 'female';
  const invalid = players.find(player => player.profile?.sex !== required);
  if (invalid) return `${displayName(invalid)} is not eligible for this ${category.gender === 'mens' ? "men's" : "women's"} category`;
  return null;
}

export function ageBlock(category, players) {
  for (const player of players) {
    const problem = ageEligibility(category.ageGroup, player.profile?.birthdate);
    if (problem) return `${displayName(player)}: ${problem}`;
  }
  return null;
}

export async function documentBlock(models, category, players) {
  const documents = await models.player_documents.find({ userId: { $in: players.map(player => player._id) } }).lean();
  const kindsByUser = new Map();
  for (const document of documents) {
    const key = String(document.userId);
    if (!kindsByUser.has(key)) kindsByUser.set(key, new Set());
    kindsByUser.get(key).add(document.kind);
  }
  for (const player of players) {
    const kinds = kindsByUser.get(String(player._id)) ?? new Set();
    const managed = player.managed === true;
    const under18 = isUnder18(player.profile?.birthdate);
    // A managed minor may show a school ID or birth certificate instead of a valid ID.
    // The representative's own ID stands in for the guardian ID for parent/guardian/coach.
    const identityOk = managed && under18
      ? kinds.has('school_id') || kinds.has('birth_certificate')
      : kinds.has('valid_id');
    if (!identityOk) {
      return managed && under18
        ? `${displayName(player)} is under 18 and needs a school ID or birth certificate on their profile before entering`
        : `${displayName(player)} needs a valid ID uploaded on their profile before entering`;
    }
    const guardianCovered = managed && ['parent', 'guardian', 'coach'].includes(player.managedRelationship);
    if (under18 && !guardianCovered && !kinds.has('guardian_id')) {
      return `${displayName(player)} is under 18 and needs a guardian ID before submitting`;
    }
    if ((category.requiresBirthCert || category.ageGroup) && !kinds.has('birth_certificate')) {
      return `${displayName(player)} needs a birth certificate for this age-group category`;
    }
  }
  return null;
}

export async function duplicateBlock(models, category, players) {
  const ids = players.map(player => player._id);
  const existing = await models.tournament_registrations.find({
    categoryId: category._id,
    playerIds: { $in: ids },
    status: { $in: LIVE_ENTRY_STATUSES },
  }).lean();
  if (existing.length === 0) return null;

  const pairKey = ids.map(String).sort().join(':');
  const samePair = existing.find(entry => entry.playerIds.map(String).sort().join(':') === pairKey);
  if (samePair) return 'This pair already has an entry in this category';

  const occupied = new Set(existing.flatMap(entry => entry.playerIds.map(String)));
  const blocked = players.find(player => occupied.has(String(player._id)));
  return `${displayName(blocked)} already has an entry in this category`;
}

export function assertNoBlock(message, code = 'ENTRY_BLOCKED') {
  if (message) fail(409, code, message);
}

/** Managed players have no login; their representative receives every notice instead. */
export async function notificationRecipients(models, userIds, session) {
  const ids = [...new Set(userIds.filter(Boolean).map(String))];
  if (ids.length === 0) return [];
  const users = await models.users.find({ _id: { $in: ids } })
    .select('managed managedBy').session(session ?? null).lean();
  const byId = new Map(users.map(user => [String(user._id), user]));
  return [...new Set(ids.map(id => {
    const user = byId.get(id);
    return user?.managed && user.managedBy ? String(user.managedBy) : id;
  }))];
}

export async function notifyPlayer(models, { userId, title, message, registrationId, tournamentId }) {
  const [recipient] = await notificationRecipients(models, [userId]);
  if (!recipient) return null;
  return models.notifications.create({
    userId: recipient, type: 'tournament', channel: 'in_app', title, message,
    related: { registrationId, tournamentId }, actionUrl: '/player/entries',
    createdAt: new Date(),
  });
}

/** Email goes to the representative for a managed player; real players keep their own address. */
export async function contactEmail(models, userId) {
  const user = await models.users.findOne({ _id: userId }).select('email managed managedBy').lean();
  if (!user) return null;
  if (user.managed && user.managedBy) {
    const owner = await models.users.findById(user.managedBy).select('email').lean();
    return owner?.email ?? null;
  }
  return user.email ?? null;
}

/** In-app notice to every active manager of a tournament (main organizer included). */
export async function notifyManagers(models, {
  tournamentId, title, message, registrationId, excludeUserId,
}) {
  const [tournament, links] = await Promise.all([
    models.tournaments.findById(tournamentId).select('organizerId').lean(),
    models.tournament_organizers
      .find({ tournamentId, status: { $ne: 'revoked' } })
      .select('userId').lean(),
  ]);
  const userIds = [...new Set([
    tournament?.organizerId ? String(tournament.organizerId) : null,
    ...links.map(link => String(link.userId)),
  ].filter(Boolean))].filter(userId => !excludeUserId || userId !== String(excludeUserId));
  if (userIds.length === 0) return;
  await models.notifications.create(userIds.map(userId => ({
    userId, type: 'tournament', channel: 'in_app', title, message,
    related: { registrationId, tournamentId }, actionUrl: '/organizer/registrations',
    createdAt: new Date(),
  })));
}

/** Expiry is evaluated lazily whenever entries are read or a partner responds. */
export async function expirePartnerInvites(models, filter = {}) {
  const now = new Date();
  const expired = await models.tournament_registrations.find({
    status: 'pending_partner', partnerExpiresAt: { $lte: now }, ...filter,
  }).limit(100).lean();
  for (const entry of expired) {
    const updated = await models.tournament_registrations.findOneAndUpdate(
      { _id: entry._id, status: 'pending_partner' },
      {
        $set: {
          status: 'cancelled', partnerStatus: 'expired',
          cancelledAt: now, cancelReason: 'Partner invite expired',
        },
      },
      { new: true },
    );
    if (updated) {
      await notifyPlayer(models, {
        userId: updated.submittedBy,
        title: 'Partner invite expired',
        message: 'Your doubles entry was cancelled because your partner did not respond in time.',
        registrationId: updated._id,
        tournamentId: updated.tournamentId,
      });
    }
  }
  return expired.length;
}
