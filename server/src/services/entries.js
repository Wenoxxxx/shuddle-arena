import { playerName } from '../../../shared/player-name.mjs';
import { randomInt } from 'node:crypto';
import { fail } from '../utils/http.js';
import { ageEligibility, isUnder18 } from './age.js';
import { signInviteToken } from './invites.js';
import { buildInviteEmail, buildInviteNoticeEmail, deliverTournamentEmail } from './tournament-mail.js';

/** README 6.1: an entry holds a slot only after approval. */
export const SLOT_STATUSES = ['active', 'approved', 'payment_submitted', 'confirmed'];
export const slotHoldingFilter = (now = new Date()) => ({
  status: { $in: SLOT_STATUSES },
  $nor: [{ status: 'approved', paymentDeadline: { $lte: now } }],
});
export const LIVE_ENTRY_STATUSES = [
  'pending', 'confirmed', 'waitlisted', 'submitted', 'pending_partner', 'pending_invitee',
  'under_review', 'approved', 'payment_submitted', 'active',
];
export const CANCELLABLE_STATUSES = ['submitted', 'pending_partner', 'pending_invitee', 'under_review', 'approved'];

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
  guest_id_unclear: 'Guest ID unclear or does not match the name',
  guest_birth_certificate_invalid: 'Guest birth certificate missing or invalid',
  other: 'Other',
};

export const DOCUMENT_REJECTION_REASONS = ['id_unclear', 'guardian_id_missing', 'birth_certificate_invalid'];
export const GUEST_DOCUMENT_REJECTION_REASONS = ['guest_id_unclear', 'guest_birth_certificate_invalid'];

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
  const query = models.tournament_registrations.countDocuments({ categoryId, ...slotHoldingFilter() });
  return session ? query.session(session) : query;
}

const displayName = player => playerName(player.profile) || 'This player';

/** Tournament-scoped guest display name (names and team only, never IDs or documents). */
export function guestDisplayName(guest) {
  const middle = guest?.middleName ? ` ${guest.middleName}` : '';
  const suffix = guest?.suffix ? ` ${guest.suffix}` : '';
  return `${guest?.firstName ?? ''}${middle} ${guest?.lastName ?? ''}${suffix}`.trim().replace(/\s+/g, ' ');
}

/** Entry display names and team, including tournament-scoped guests. */
export function entryDisplayParts(entry, usersById) {
  const accounts = (entry?.playerIds ?? []).map(playerId => usersById?.get(String(playerId))).filter(Boolean);
  const names = accounts.map(user => playerName(user.profile)).filter(Boolean);
  const guestNames = (entry?.guests ?? []).map(guestDisplayName).filter(Boolean);
  return {
    names: [...names, ...guestNames],
    name: [...names, ...guestNames].join(' / ') || 'Player',
    team: String(entry?.teamName ?? accounts[0]?.profile?.team ?? '').trim() || 'None',
    hasGuests: (entry?.guests ?? []).length > 0,
  };
}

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
    const under18 = isUnder18(player.profile?.birthdate);
    if (!kinds.has('valid_id')) {
      return `${displayName(player)} needs a valid ID uploaded on their profile before entering`;
    }
    if (under18 && !kinds.has('guardian_id')) {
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

/** Every account receives its own notices. */
export async function notificationRecipients(models, userIds, _session) {
  const ids = [...new Set(userIds.filter(Boolean).map(String))];
  return ids;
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

/** Email goes to the account itself. */
export async function contactEmail(models, userId) {
  const user = await models.users.findOne({ _id: userId }).select('email').lean();
  if (!user) return null;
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

/** Expiry is evaluated lazily whenever entries are read or an invite is answered. */
export async function expirePartnerInvites(models, config, filter = {}) {
  const now = new Date();
  const [partnerExpired, inviteeExpired] = await Promise.all([
    models.tournament_registrations.find({
      status: 'pending_partner', partnerExpiresAt: { $lte: now }, ...filter,
    }).limit(100).lean(),
    models.tournament_registrations.find({
      status: 'pending_invitee', inviteExpiresAt: { $lte: now }, ...filter,
    }).limit(100).lean(),
  ]);
  for (const entry of partnerExpired) {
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
    if (updated) await notifyInviteSides(models, config, updated, 'expired');
  }
  for (const entry of inviteeExpired) {
    const updated = await models.tournament_registrations.findOneAndUpdate(
      { _id: entry._id, status: 'pending_invitee' },
      {
        $set: {
          status: 'cancelled', inviteStatus: 'expired',
          cancelledAt: now, cancelReason: 'Invite expired',
        },
      },
      { new: true },
    );
    if (updated) await notifyInviteSides(models, config, updated, 'expired');
  }
  return partnerExpired.length + inviteeExpired.length;
}

function inviteLinks(config, entry, userId, nonce, expiresAt, kind) {
  const base = `${config.CORS_ORIGIN ?? ''}/invite/${entry._id}`;
  const link = action => `${base}?action=${action}&token=${encodeURIComponent(signInviteToken(config, {
    entryId: String(entry._id), userId: String(userId), action, nonce, expiresAt,
  }))}`;
  return { acceptUrl: link('accept'), declineUrl: link('decline'), kind };
}

/** Email an invite with one-time Accept/Decline links; also used for the 24-hour reminder. */
export async function sendInviteEmail(models, config, entry, { kind, invitee, submitter, tournament, category }) {
  const isPartner = kind === 'partner';
  const nonce = isPartner ? entry.partnerInviteNonce : entry.inviteNonce;
  const expiresAt = isPartner ? entry.partnerExpiresAt : entry.inviteExpiresAt;
  if (!nonce || !expiresAt) return null;
  const { acceptUrl, declineUrl } = inviteLinks(config, entry, invitee._id, nonce, expiresAt, kind);
  const email = buildInviteEmail({
    kind,
    inviterName: playerName(submitter.profile) || submitter.email,
    inviterTeam: submitter.profile?.team ?? '',
    inviterCity: submitter.profile?.address?.cityName ?? '',
    inviteeName: playerName(invitee.profile) || invitee.email,
    tournamentName: tournament.name,
    category,
    amount: entry.amount,
    currency: entry.currency,
    expiryText: new Intl.DateTimeFormat('en-PH', { timeZone: 'Asia/Manila', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(expiresAt)),
    acceptUrl,
    declineUrl,
  });
  await notifyPlayer(models, {
    userId: invitee._id,
    title: isPartner ? 'Doubles partner invite' : 'Tournament entry invite',
    message: `${playerName(submitter.profile)} invited you to enter ${tournament.name}. Accept or decline from My entries.`,
    registrationId: entry._id,
    tournamentId: entry.tournamentId,
  });
  await deliverTournamentEmail(models, config, { to: invitee.email, ...email });
  return email;
}

async function inviteContext(models, entry) {
  const [tournament, category, users] = await Promise.all([
    models.tournaments.findById(entry.tournamentId).select('name').lean(),
    entry.categoryId ? models.tournament_categories.findById(entry.categoryId).select('type gender ageGroup levelLabel entryFee').lean() : null,
    models.users.find({ _id: { $in: [entry.submittedBy, entry.partnerId, entry.registrantId].filter(Boolean) } })
      .select('email profile').lean(),
  ]);
  const byId = new Map(users.map(user => [String(user._id), user]));
  return { tournament, category, byId };
}

/** Notice to both sides of an invite on accept, decline, expiry or cancellation. */
export async function notifyInviteSides(models, config, entry, event, note) {
  const otherId = entry.registrantId && (entry.status === 'pending_invitee' || entry.inviteStatus)
    ? entry.registrantId
    : entry.partnerId;
  const { tournament, category, byId } = await inviteContext(models, entry);
  if (!tournament) return;
  const submitter = byId.get(String(entry.submittedBy));
  const other = byId.get(String(otherId));
  const names = [submitter, other].filter(Boolean).map(user => playerName(user.profile) || user.email).join(' / ');
  const email = buildInviteNoticeEmail({
    kind: entry.partnerId ? 'partner' : 'registrant', event, tournamentName: tournament.name,
    playerNames: names, category, entryCode: entry.entryCode ?? '', note,
  });
  const messages = {
    accepted: 'The invite was accepted. The entry is now under review.',
    declined: 'The invite was declined. The entry was cancelled and the slot released.',
    expired: 'The invite expired without an answer. The entry was cancelled and the slot released.',
    cancelled: 'The entry was cancelled by the submitter.',
  };
  for (const user of [submitter, other].filter(Boolean)) {
    await notifyPlayer(models, {
      userId: user._id,
      title: email.subject.split('·')[0].trim(),
      message: messages[event] ?? event,
      registrationId: entry._id,
      tournamentId: entry.tournamentId,
    });
    if (user.email) await deliverTournamentEmail(models, config, { to: user.email, ...email });
  }
}

/** One reminder email per invite, sent when expiry is within 24 hours. Call lazily on entry reads. */
export async function sendInviteReminders(models, config, now = new Date()) {
  const soon = new Date(now.getTime() + 24 * 3600000);
  const [partners, invitees] = await Promise.all([
    models.tournament_registrations.find({
      status: 'pending_partner', partnerExpiresAt: { $gt: now, $lte: soon }, partnerInviteReminderSentAt: { $exists: false },
    }).limit(50).lean(),
    models.tournament_registrations.find({
      status: 'pending_invitee', inviteExpiresAt: { $gt: now, $lte: soon }, inviteReminderSentAt: { $exists: false },
    }).limit(50).lean(),
  ]);
  let sent = 0;
  for (const entry of partners) {
    const { tournament, category, byId } = await inviteContext(models, entry);
    if (!tournament) continue;
    const invitee = byId.get(String(entry.partnerId));
    const submitter = byId.get(String(entry.submittedBy));
    if (!invitee || !submitter) continue;
    await sendInviteEmail(models, config, entry, { kind: 'partner', invitee, submitter, tournament, category });
    await models.tournament_registrations.updateOne({ _id: entry._id }, { $set: { partnerInviteReminderSentAt: now } });
    sent += 1;
  }
  for (const entry of invitees) {
    const { tournament, category, byId } = await inviteContext(models, entry);
    if (!tournament) continue;
    const invitee = byId.get(String(entry.registrantId));
    const submitter = byId.get(String(entry.submittedBy));
    if (!invitee || !submitter) continue;
    await sendInviteEmail(models, config, entry, { kind: 'registrant', invitee, submitter, tournament, category });
    await models.tournament_registrations.updateOne({ _id: entry._id }, { $set: { inviteReminderSentAt: now } });
    sent += 1;
  }
  return sent;
}
