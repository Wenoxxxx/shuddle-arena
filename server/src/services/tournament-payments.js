import { playerName } from '../../../shared/player-name.mjs';
import mongoose from 'mongoose';
import { fail, sameId } from '../utils/http.js';
import { notifyPlayer, notifyManagers, notificationRecipients, contactEmail } from './entries.js';
import { recordActivity } from './activity.js';
import { syncPaymentStatus } from './payments.js';
import { storePaymentProof, removePaymentProof } from './payment-proofs.js';
import { buildPaymentEmail, deliverTournamentEmail } from './tournament-mail.js';

export const JERSEY_SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL'];
export const PAYMENT_METHODS = ['gcash', 'bank'];
export const PAYMENT_REJECTION_REASONS = {
  amount_not_exact: 'Amount is not exact',
  unclear_proof: 'Proof is unclear',
  wrong_account_or_reference: 'Wrong account or reference number',
  other: 'Other',
};
/** Entries that hold a slot and appear on the official players list. */
export const OFFICIAL_LIST_STATUSES = ['approved', 'payment_submitted', 'active'];
export const DEFAULT_REMINDER_HOURS = 24;

const HOUR = 3600000;
const toCents = value => Math.round(Number(value) * 100);
const displayName = user => playerName(user?.profile) || user?.email || 'Player';

/** Why an entry cannot take a payment right now (null when it can). */
export function paymentWindowBlock(entry, now = new Date()) {
  if (entry.status !== 'approved') return 'This entry is not waiting for payment';
  if (!entry.paymentDeadline) return 'The organizer has not set a payment deadline for this tournament yet';
  if (now > new Date(entry.paymentDeadline)) return 'The payment deadline has passed';
  return null;
}

async function entryContext(models, entry) {
  const [tournament, category, users] = await Promise.all([
    models.tournaments.findById(entry.tournamentId).select('name payment contactPerson jerseyOption').lean(),
    models.tournament_categories.findById(entry.categoryId).select('type gender ageGroup levelLabel').lean(),
    models.users.find({ _id: { $in: entry.playerIds } }).select('email profile').lean(),
  ]);
  const byId = new Map(users.map(user => [String(user._id), user]));
  return {
    tournament, category,
    users: (entry.playerIds ?? []).map(playerId => byId.get(String(playerId))).filter(Boolean),
  };
}

/** In-app notice plus email to every player on the entry. Email failures never fail the request. */
async function informPlayers(models, config, entry, { kind, tournament, category, users, extra = {} }) {
  const names = users.map(displayName).join(' & ');
  const messages = {
    reminder: {
      title: 'Payment due soon',
      message: `Payment for ${entry.entryCode} (${tournament.name}) is due by ${new Date(entry.paymentDeadline).toLocaleString('en-PH', { timeZone: 'Asia/Manila' })}.`,
    },
    expired: {
      title: 'Entry expired',
      message: `${entry.entryCode} (${tournament.name}) expired because payment was not received by the deadline. The slot was released.`,
    },
    confirmed: {
      title: 'Payment confirmed',
      message: `Your payment for ${entry.entryCode} (${tournament.name}) is confirmed. You are ready to compete.`,
    },
    rejected: {
      title: 'Payment proof rejected',
      message: extra.resubmitAllowed
        ? `Your payment proof for ${entry.entryCode} was rejected (${extra.reasonLabel}). Send a new proof before the deadline.`
        : `Your payment proof for ${entry.entryCode} was rejected (${extra.reasonLabel}) and the deadline has passed; the entry expired.`,
    },
  };
  await Promise.all(users.map(user => notifyPlayer(models, {
    userId: user._id, title: messages[kind].title, message: messages[kind].message,
    registrationId: entry._id, tournamentId: entry.tournamentId,
  })));
  const letter = buildPaymentEmail({
    kind,
    tournamentName: tournament.name,
    entryCode: entry.entryCode,
    playerNames: names,
    category,
    teamName: entry.teamName,
    amount: entry.amount,
    currency: entry.currency ?? 'PHP',
    paymentDeadline: entry.paymentDeadline,
    reasonLabel: extra.reasonLabel,
    note: extra.note,
    contactPerson: tournament.contactPerson ?? {},
    resubmitAllowed: extra.resubmitAllowed,
  });
  // Payment mail goes to the entry submitter; a doubles partner only sees the status in-app.
  const email = await contactEmail(models, entry.submittedBy) ?? users.map(user => user.email).find(Boolean);
  if (email) await deliverTournamentEmail(models, config, {
    to: email, subject: letter.subject, textContent: letter.textContent,
  });
}

/**
 * Expire approved entries whose deadline has passed and that have no proof waiting.
 * Expired entries no longer count toward the slot total.
 */
export async function expireOverdueEntries({ models, config, now = new Date(), limit = 200 }) {
  const overdue = await models.tournament_registrations.find({
    status: 'approved', paymentDeadline: { $lte: now },
  }).limit(limit).lean();
  let expired = 0;
  for (const entry of overdue) {
    const updated = await models.tournament_registrations.findOneAndUpdate(
      { _id: entry._id, status: 'approved' },
      { $set: { status: 'expired', expiredAt: now } },
      { new: true },
    );
    if (!updated) continue;
    expired += 1;
    const { tournament, category, users } = await entryContext(models, updated);
    if (tournament) {
      await informPlayers(models, config, updated, { kind: 'expired', tournament, category, users });
    }
    recordActivity(models, {
      actorId: null, targetId: updated._id, targetType: 'registration', action: 'entry_expired',
      reason: 'System: payment deadline passed; slot released',
      before: JSON.stringify({ status: 'approved' }), after: JSON.stringify({ status: 'expired' }),
    });
  }
  return expired;
}

/** One reminder per entry, sent the configured number of hours before its deadline. */
export async function sendPaymentReminders({ models, config, now = new Date(), limit = 200 }) {
  const candidates = await models.tournament_registrations.find({
    status: 'approved', paymentDeadline: { $gt: now }, paymentReminderSentAt: null,
  }).limit(limit).lean();
  let sent = 0;
  for (const entry of candidates) {
    const { tournament, category, users } = await entryContext(models, entry);
    if (!tournament) continue;
    const leadHours = tournament.payment?.reminderLeadHours ?? DEFAULT_REMINDER_HOURS;
    if (new Date(entry.paymentDeadline).getTime() - now.getTime() > leadHours * HOUR) continue;
    const claimed = await models.tournament_registrations.findOneAndUpdate(
      { _id: entry._id, status: 'approved', paymentReminderSentAt: null },
      { $set: { paymentReminderSentAt: now } },
      { new: true },
    );
    if (!claimed) continue;
    sent += 1;
    await informPlayers(models, config, claimed, { kind: 'reminder', tournament, category, users });
  }
  return sent;
}

/** Lazy job runner: called on reads so deadlines apply even without the scheduled job. */
export async function runDuePaymentJobs({ models, config, now = new Date() }) {
  const expired = await expireOverdueEntries({ models, config, now });
  const reminders = await sendPaymentReminders({ models, config, now });
  return { expired, reminders };
}

/** Player submits a proof. Amount must match the entry exactly; jersey sizes only if offered. */
export async function submitPayment({ models, connection, entry, user, input, file, now = new Date() }) {
  if (await models.payments.exists({ registrationId: entry._id, status: 'pending' })) {
    fail(409, 'PAYMENT_PENDING', 'A payment proof for this entry is already waiting for review');
  }
  const blocked = paymentWindowBlock(entry, now);
  if (blocked) fail(409, 'PAYMENT_CLOSED', blocked);
  const { tournament, category, users } = await entryContext(models, entry);
  if (!tournament) fail(404, 'NOT_FOUND', 'Tournament not found');

  if (toCents(input.amountPaid) !== toCents(entry.amount)) {
    fail(422, 'AMOUNT_MISMATCH', `The amount must match the entry amount exactly: PHP ${Number(entry.amount).toLocaleString('en-PH')}`);
  }

  const sizes = input.jerseySizes ?? [];
  const playerIds = (entry.playerIds ?? []).map(String);
  if (!tournament.jerseyOption && sizes.length > 0) {
    fail(422, 'JERSEY_NOT_OFFERED', 'This tournament does not offer jerseys');
  }
  if (tournament.jerseyOption) {
    const sized = sizes.map(item => String(item.playerId));
    const complete = playerIds.every(playerId => sized.includes(playerId));
    const valid = sizes.every(item => playerIds.includes(String(item.playerId)));
    const unique = new Set(sized).size === sized.length;
    if (!complete || !valid || !unique) {
      fail(422, 'VALIDATION_ERROR', 'Choose one jersey size for each player in this entry');
    }
  }

  if (!file) fail(422, 'PROOF_REQUIRED', 'Upload a screenshot or receipt of the payment');

  const stored = await storePaymentProof({ connection, file });
  let payment;
  try {
    payment = await connection.transaction(async session => {
      const moved = await models.tournament_registrations.findOneAndUpdate(
        { _id: entry._id, status: 'approved', paymentDeadline: { $gte: now } },
        { $set: { status: 'payment_submitted' } },
        { new: true, session },
      );
      if (!moved) fail(409, 'CONFLICT', 'This entry changed or its deadline passed; reload and try again');
      const [created] = await models.payments.create([{
        userId: entry.submittedBy ?? user._id,
        type: 'tournament',
        registrationId: entry._id,
        amount: entry.amount,
        currency: entry.currency ?? 'PHP',
        method: input.method === 'gcash' ? 'gcash' : 'bank',
        provider: input.method === 'gcash' ? 'GCash' : 'Bank transfer',
        providerReference: input.reference,
        status: 'pending',
        createdAt: now,
        submittedBy: user._id,
        submittedAt: now,
        proofFileId: stored.fileId,
        proofContentType: stored.contentType,
        proofSize: stored.size,
        proofOriginalName: stored.originalName,
        jerseySizes: sizes.map(item => ({ playerId: item.playerId, size: item.size })),
      }], { session });
      await syncPaymentStatus(models, { registrationId: entry._id }, session);
      return created;
    });
  } catch (error) {
    await removePaymentProof(connection, stored.fileId);
    if (error?.code === 11000) fail(409, 'DUPLICATE_REFERENCE', 'This reference number was already submitted');
    throw error;
  }

  const submitterName = displayName(user);
  await notifyManagers(models, {
    tournamentId: entry.tournamentId,
    title: 'Payment proof submitted',
    message: `${submitterName} sent a payment proof for ${entry.entryCode}. Review it on the Payments page.`,
    registrationId: entry._id,
  });
  const recipients = await notificationRecipients(models, [
    ...users.map(player => player._id), entry.submittedBy,
  ]);
  await Promise.all(recipients.filter(recipient => !sameId(recipient, user._id)).map(recipient => notifyPlayer(models, {
    userId: recipient, title: 'Payment proof submitted',
    message: `${submitterName} submitted the payment proof for ${entry.entryCode}.`,
    registrationId: entry._id, tournamentId: entry.tournamentId,
  })));
  recordActivity(models, {
    actorId: user._id, targetId: entry._id, targetType: 'registration', action: 'payment_submitted',
    reason: `Reference ${input.reference}`,
    before: JSON.stringify({ status: 'approved' }), after: JSON.stringify({ status: 'payment_submitted' }),
  });
  return { payment, entry: { ...entry, status: 'payment_submitted', paymentStatus: 'pending' }, tournament, category };
}

/** Confirm or reject a waiting proof. Only a pending proof on a payment_submitted entry can be decided. */
export async function decidePayment({ models, connection, config, payment, entry, actor, input, now = new Date() }) {
  if (payment.status !== 'pending' || entry.status !== 'payment_submitted') {
    fail(409, 'ALREADY_DECIDED', 'This payment proof was already decided or is no longer waiting');
  }
  const { tournament, category, users } = await entryContext(models, entry);
  if (!tournament) fail(404, 'NOT_FOUND', 'Tournament not found');

  if (input.action === 'confirm') {
    if (toCents(payment.amount) !== toCents(entry.amount)) {
      fail(409, 'AMOUNT_MISMATCH', 'The amount on this proof is not exact; reject it with a reason instead');
    }
    await connection.transaction(async session => {
      const paid = await models.payments.findOneAndUpdate(
        { _id: payment._id, status: 'pending' },
        { $set: { status: 'paid', paidAt: now, confirmedBy: actor._id, confirmedAt: now } },
        { new: true, session },
      );
      if (!paid) fail(409, 'ALREADY_DECIDED', 'This payment proof was already decided');
      const active = await models.tournament_registrations.findOneAndUpdate(
        { _id: entry._id, status: 'payment_submitted' },
        { $set: { status: 'active' } },
        { new: true, session },
      );
      if (!active) fail(409, 'ALREADY_DECIDED', 'This entry was already decided');
      await syncPaymentStatus(models, { registrationId: entry._id }, session);
    });
    await informPlayers(models, config, { ...entry, status: 'active' }, { kind: 'confirmed', tournament, category, users });
    recordActivity(models, {
      actorId: actor._id, targetId: entry._id, targetType: 'registration', action: 'payment_confirmed',
      reason: `Payment ${payment.providerReference} confirmed`,
      before: JSON.stringify({ status: 'payment_submitted' }), after: JSON.stringify({ status: 'active' }),
    });
    return { status: 'active' };
  }

  const reasonLabel = PAYMENT_REJECTION_REASONS[input.rejectionReason];
  const resubmitAllowed = now <= new Date(entry.paymentDeadline);
  const nextEntryStatus = resubmitAllowed ? 'approved' : 'expired';
  await connection.transaction(async session => {
    const failed = await models.payments.findOneAndUpdate(
      { _id: payment._id, status: 'pending' },
      { $set: {
        status: 'failed', rejectionReason: input.rejectionReason,
        ...(input.note ? { rejectionNote: input.note } : {}),
        confirmedBy: actor._id, confirmedAt: now,
      } },
      { new: true, session },
    );
    if (!failed) fail(409, 'ALREADY_DECIDED', 'This payment proof was already decided');
    const back = await models.tournament_registrations.findOneAndUpdate(
      { _id: entry._id, status: 'payment_submitted' },
      { $set: {
        status: nextEntryStatus,
        ...(resubmitAllowed ? {} : { expiredAt: now }),
      } },
      { new: true, session },
    );
    if (!back) fail(409, 'ALREADY_DECIDED', 'This entry was already decided');
    await syncPaymentStatus(models, { registrationId: entry._id }, session);
  });
  await informPlayers(models, config, { ...entry, status: nextEntryStatus }, {
    kind: 'rejected', tournament, category, users,
    extra: { reasonLabel, note: input.note, resubmitAllowed },
  });
  recordActivity(models, {
    actorId: actor._id, targetId: entry._id, targetType: 'registration', action: 'payment_rejected',
    reason: [reasonLabel, input.note].filter(Boolean).join(' — '),
    before: JSON.stringify({ status: 'payment_submitted' }), after: JSON.stringify({ status: nextEntryStatus }),
  });
  return { status: nextEntryStatus };
}

/** Record cash received in person for an approved entry without a player proof upload. */
export async function recordManualCashPayment({ models, connection, config, entry, actor, reference, now = new Date() }) {
  const blocked = paymentWindowBlock(entry, now);
  if (blocked) fail(409, 'PAYMENT_CLOSED', blocked);
  if (entry.paymentStatus !== 'unpaid') fail(409, 'CONFLICT', 'This entry is not awaiting an unpaid payment');

  const { tournament, category, users } = await entryContext(models, entry);
  if (!tournament) fail(404, 'NOT_FOUND', 'Tournament not found');

  let recorded;
  try {
    recorded = await connection.transaction(async session => {
      const active = await models.tournament_registrations.findOneAndUpdate(
        { _id: entry._id, status: 'approved', paymentStatus: 'unpaid', paymentDeadline: { $gte: now } },
        { $set: { status: 'active' } },
        { new: true, session },
      );
      if (!active) fail(409, 'CONFLICT', 'This entry changed or its payment deadline passed');

      const [payment] = await models.payments.create([{
        userId: entry.registeredBy,
        type: 'tournament',
        registrationId: entry._id,
        amount: entry.amount,
        currency: entry.currency ?? 'PHP',
        method: 'cash',
        provider: 'Cash / in person',
        ...(reference ? { providerReference: reference } : {}),
        status: 'paid',
        createdAt: now,
        paidAt: now,
        confirmedBy: actor._id,
        confirmedAt: now,
      }], { session });
      active.paymentStatus = await syncPaymentStatus(models, { registrationId: entry._id }, session);
      await models.admin_audit.create([{
        actorId: actor._id, targetId: entry._id, targetType: 'registration',
        action: 'manual_payment_recorded', reason: 'Cash payment received in person',
        before: JSON.stringify({ status: 'approved', paymentStatus: 'unpaid' }),
        after: JSON.stringify({ status: 'active', paymentStatus: 'paid', method: 'cash', amount: entry.amount }),
        createdAt: now,
      }], { session });
      return { entry: active, payment };
    });
  } catch (error) {
    if (error?.code === 11000) fail(409, 'DUPLICATE_REFERENCE', 'This reference number was already recorded');
    throw error;
  }

  await informPlayers(models, config, recorded.entry, { kind: 'confirmed', tournament, category, users });
  return recorded;
}

/** Slot-aware totals for the manager Payments page (collected, to verify, unpaid, per category). */
export async function paymentTotals(models, tournamentFilter) {
  // Aggregation does not cast strings to ObjectIds the way find() does, so cast explicitly.
  const match = typeof tournamentFilter === 'string'
    ? new mongoose.Types.ObjectId(tournamentFilter) : tournamentFilter;
  const rows = await models.tournament_registrations.aggregate([
    { $match: { tournamentId: match, status: { $in: ['approved', 'payment_submitted', 'active'] } } },
    { $group: { _id: { categoryId: '$categoryId', status: '$status' }, count: { $sum: 1 }, amount: { $sum: '$amount' } } },
  ]);
  const summary = { collected: 0, toVerify: 0, unpaid: 0, paidCount: 0, toVerifyCount: 0, unpaidCount: 0 };
  const perCategory = new Map();
  for (const row of rows) {
    const key = String(row._id.categoryId);
    if (!perCategory.has(key)) {
      perCategory.set(key, { categoryId: key, collected: 0, toVerify: 0, unpaid: 0, paidCount: 0, unpaidCount: 0, toVerifyCount: 0 });
    }
    const bucket = perCategory.get(key);
    if (row._id.status === 'active') {
      summary.collected += row.amount; summary.paidCount += row.count;
      bucket.collected += row.amount; bucket.paidCount += row.count;
    } else if (row._id.status === 'payment_submitted') {
      summary.toVerify += row.amount; summary.toVerifyCount += row.count;
      bucket.toVerify += row.amount; bucket.toVerifyCount += row.count;
    } else {
      summary.unpaid += row.amount; summary.unpaidCount += row.count;
      bucket.unpaid += row.amount; bucket.unpaidCount += row.count;
    }
  }
  return { summary, perCategory: [...perCategory.values()] };
}
