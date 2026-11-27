import { playerName } from '../../../shared/player-name.mjs';
// Player withdrawals, manager decisions on late requests, walkover confirmation,
// late-entry actions, and tournament postponement or cancellation.
//
// Concurrency: every state change is a conditional update on the current status
// (compare-and-set) inside one transaction with its refund record, audit rows and
// in-app notifications. A refund record is unique per entry, so two paths that both
// queue a refund (for example a withdrawal and a tournament cancellation) cannot
// create two. Emails are sent after commit and never fail the request.

import { fail, isAdmin, sameId } from '../utils/http.js';
import { tournamentAccess } from '../middleware/authorization.js';
import { CANCEL_REASONS } from '../validators/entries.js';
import { LIVE_ENTRY_STATUSES, notificationRecipients } from './entries.js';
import { releaseTournamentCourtBlocks } from './scheduling.js';
import { manilaDayKey } from './manila-time.js';
import { afterRecalculation, categoryLabel, matchHasProgress, recalculateCategory } from './results.js';
import { createDrawsService } from './draws.js';
import { buildNoticeEmail, deliverTournamentEmail, formatManilaDate, formatMoney } from './tournament-mail.js';
import { notifyUsers } from './notifications.js';

export const WITHDRAWABLE_STATUSES = ['active', 'payment_submitted'];
const WITHDRAWAL_TOURNAMENT_STATUSES = ['open', 'closed', 'ongoing', 'postponed'];
const PAID_STATUSES = ['active', 'payment_submitted'];
const UNPAID_LIVE_STATUSES = LIVE_ENTRY_STATUSES.filter(status => !PAID_STATUSES.includes(status));
const displayName = user => playerName(user?.profile) || 'Player';
const reasonText = (reason, note) => [CANCEL_REASONS[reason] ?? reason, note].filter(Boolean).join(' — ');
const json = value => JSON.stringify(value ?? null);

const ORGANIZER_CANCELLABLE_STATUSES = ['approved', 'payment_submitted', 'active'];

/** Whether a manager may still cancel this entry (approved, open tournament, before its first day). */
export function organizerCanCancel(entry, tournament, at = new Date()) {
  const dayStart = tournament ? tournamentDayStart(tournament) : null;
  return ORGANIZER_CANCELLABLE_STATUSES.includes(entry.status)
    && WITHDRAWAL_TOURNAMENT_STATUSES.includes(tournament?.status)
    && (!dayStart || at < dayStart);
}

/** Midnight (Manila) of the tournament's first day; null when no start date is set. */
export function tournamentDayStart(tournament) {
  return tournament.startsAt ? new Date(`${manilaDayKey(tournament.startsAt)}T00:00:00+08:00`) : null;
}

/** Player may withdraw directly until the cutoff; with no cutoff set, until the tournament starts. */
export function withdrawalDeadline(tournament) {
  return tournament.payment?.withdrawalCutoff ?? tournament.startsAt ?? null;
}

function isPaid(entry) {
  return entry.paymentStatus === 'paid' || PAID_STATUSES.includes(entry.status);
}

async function managerIds(models, tournamentId, session) {
  const [tournament, links] = await Promise.all([
    models.tournaments.findById(tournamentId).select('organizerId').session(session ?? null).lean(),
    models.tournament_organizers.find({ tournamentId, status: { $ne: 'revoked' } }).select('userId').session(session ?? null).lean(),
  ]);
  return [...new Set([tournament?.organizerId, ...links.map(link => link.userId)].filter(Boolean).map(String))];
}

async function notifyAll(models, session, userIds, { title, message, tournamentId, registrationId, actionUrl = '/player/entries', type = 'tournament' }) {
  const unique = await notificationRecipients(models, userIds, session);
  if (!unique.length) return;
  await models.notifications.create(unique.map(userId => ({
    userId, type, channel: 'in_app', title, message,
    related: { tournamentId, ...(registrationId ? { registrationId } : {}) }, actionUrl,
  })), { session, ordered: true });
}

async function audit(models, session, rows) {
  if (!rows.length) return;
  await models.admin_audit.create(rows.map(row => ({
    reason: row.reason ?? row.action.replaceAll('_', ' '), ...row,
    before: json(row.before), after: json(row.after), createdAt: new Date(),
  })), { session, ordered: true });
}

async function unplayedMatches(models, entryId, session) {
  const matches = await models.matches.find({ registrationIds: entryId, status: 'scheduled' })
    .select('round matchNumber gameNumber labelA labelB status score scoreState defaultDueAt entryA entryB')
    .session(session ?? null).lean();
  return matches.filter(match => !matchHasProgress(match) && match.entryA && match.entryB);
}

const describe = match => ({
  matchId: String(match._id), round: match.round, matchNumber: match.matchNumber,
  gameNumber: match.gameNumber ?? null, labelA: match.labelA ?? 'TBD', labelB: match.labelB ?? 'TBD', status: match.status,
});

export function createWithdrawalsService(models, connection, config, { now = () => new Date() } = {}) {
  const mailQueue = () => {
    const queue = [];
    return {
      add: letter => queue.push(letter),
      send: async () => {
        for (const { userIds, ...letter } of queue) {
          const users = await models.users.find({ _id: { $in: userIds } }).select('email').lean();
          for (const to of [...new Set(users.map(user => user.email).filter(Boolean))]) {
            await deliverTournamentEmail(models, config, { to, subject: letter.subject, textContent: letter.textContent }).catch(() => {});
          }
        }
      },
    };
  };

  async function entryFacts(entry, session) {
    const [tournament, category, users] = await Promise.all([
      models.tournaments.findById(entry.tournamentId).session(session ?? null).lean(),
      entry.categoryId ? models.tournament_categories.findById(entry.categoryId).session(session ?? null).lean() : null,
      models.users.find({ _id: { $in: entry.playerIds } }).select('profile email').session(session ?? null).lean(),
    ]);
    return { tournament, category, users, names: users.map(displayName).join(' & ') };
  }

  const letter = (facts, entry, subject, intro, details = [], note) => buildNoticeEmail({
    subject, intro, tournamentName: facts.tournament.name, entryCode: entry.entryCode, playerNames: facts.names,
    category: facts.category, teamName: entry.teamName, details, note, contactPerson: facts.tournament.contactPerson ?? {},
  });

  async function queueRefund(session, entry, { source, reasonText: text, requestedBy }) {
    const existing = await models.refunds.exists({ type: 'tournament', registrationId: entry._id }).session(session);
    if (existing) return null;
    const payment = await models.payments.findOne({ registrationId: entry._id, type: 'tournament' })
      .sort({ createdAt: -1 }).select('_id').session(session).lean();
    const at = now();
    const [refund] = await models.refunds.create([{
      type: 'tournament', bookingId: null, registrationId: entry._id, paymentId: payment?._id ?? null,
      amount: entry.amount ?? 0, currency: entry.currency ?? 'PHP', source, reason: text,
      requestedBy: requestedBy ?? null, status: 'pending', refundedAmount: null, reference: '', note: '',
      decidedBy: null, decidedAt: null, proofFileId: null, createdAt: at, updatedAt: at,
    }], { session });
    return refund;
  }

  /**
   * Withdraw an active entry inside the caller's transaction. In doubles the whole entry ends.
   * The slot is released automatically (withdrawn entries do not count toward slots). When the
   * draw is locked the entry stays in its matches until a manager confirms the walkover list.
   */
  async function performWithdrawal(session, entry, actor, { source, reason, note, beforeCutoff, extraFilter = {}, extraSet = {} }, mail) {
    const facts = await entryFacts(entry, session);
    const drawLocked = facts.category?.drawStatus === 'locked';
    const inDraw = Boolean(await models.matches.exists({ registrationIds: entry._id }).session(session));
    if (await models.matches.exists({ registrationIds: entry._id, status: 'live' }).session(session)) {
      fail(409, 'CONFLICT', 'This entry has a match in progress. Withdraw after the match ends.');
    }
    const paid = isPaid(entry);
    const at = now();
    const text = reasonText(reason, note);
    const updated = await models.tournament_registrations.findOneAndUpdate(
      { _id: entry._id, status: entry.status, ...extraFilter },
      { $set: {
        status: 'withdrawn', cancelledAt: at, cancelReason: text,
        refundStatus: paid ? 'refund_pending' : null,
        withdrawal: {
          at, by: actor._id, reason, note: note ?? '', beforeCutoff, drawLocked,
          walkoversConfirmedAt: null, walkoversConfirmedBy: null,
        },
        ...extraSet,
      } },
      { new: true, runValidators: true, session },
    ).lean();
    if (!updated) fail(409, 'CONFLICT', 'The entry changed; reload and try again');
    const refund = paid ? await queueRefund(session, entry, { source, reasonText: text, requestedBy: actor._id }) : null;
    // Walkovers are automatic: unplayed matches flip as soon as the entry withdraws.
    const pending = inDraw ? await unplayedMatches(models, entry._id, session) : [];
    const locked = facts.tournament?.resultsLockedAt;
    let recalculated = null;
    if (pending.length && !locked) {
      await models.tournament_registrations.updateOne({ _id: entry._id }, { $set: {
        'withdrawal.walkoversConfirmedAt': at, 'withdrawal.walkoversConfirmedBy': actor._id,
      } }, { session });
      await audit(models, session, [{
        actorId: actor._id, targetId: entry._id, targetType: 'registration', action: 'withdrawal_walkovers_confirmed', reason: text,
        before: { walkoversConfirmedAt: null }, after: { walkoversConfirmedAt: at, matches: pending.map(match => String(match._id)) },
      }]);
      if (entry.categoryId) {
        recalculated = await recalculateCategory(models, session, entry.categoryId, { mode: 'skip', actorId: actor._id, at });
      }
    }
    const needsWalkovers = pending.length > 0 && Boolean(locked);
    await audit(models, session, [
      {
        actorId: actor._id, targetId: entry._id, targetType: 'registration', action: 'entry_withdrawn', reason: text,
        before: { status: entry.status, refundStatus: entry.refundStatus ?? null },
        after: { status: 'withdrawn', refundStatus: updated.refundStatus ?? null, beforeCutoff, drawLocked, source },
      },
      ...(refund ? [{
        actorId: actor._id, targetId: refund._id, targetType: 'refund', action: 'refund_queued', reason: text,
        before: null, after: { registrationId: entry._id, amount: refund.amount, source },
      }] : []),
    ]);
    const others = entry.playerIds.filter(playerId => !sameId(playerId, actor._id));
    const policy = facts.tournament.payment?.refundPolicyText;
    const refundLine = paid ? `A refund of up to ${formatMoney(entry.amount, entry.currency ?? 'PHP')} is pending and follows the refund policy${policy ? `: ${policy}` : '.'}` : null;
    await notifyAll(models, session, entry.playerIds.filter(playerId => sameId(playerId, actor._id)), {
      title: 'Entry withdrawn', tournamentId: entry.tournamentId, registrationId: entry._id,
      message: `${entry.entryCode} (${facts.tournament.name}) is withdrawn.${paid ? ' Refund status: pending.' : ''}`,
    });
    if (others.length) {
      await notifyAll(models, session, others, {
        title: facts.category?.type === 'doubles' ? 'Your doubles entry was withdrawn' : 'Entry withdrawn',
        tournamentId: entry.tournamentId, registrationId: entry._id,
        message: `${entry.entryCode} (${facts.tournament.name}) was withdrawn${entry.playerIds.some(playerId => sameId(playerId, actor._id)) ? ` by ${displayName(actor)}` : ' after the organizer approved the request'}: ${text}. The whole entry has ended.`,
      });
    }
    await notifyAll(models, session, await managerIds(models, entry.tournamentId, session), {
      title: needsWalkovers ? 'Withdrawal needs a bracket fix' : 'Entry withdrawn',
      tournamentId: entry.tournamentId, registrationId: entry._id, actionUrl: '/organizer/registrations?tab=withdrawals',
      message: `${entry.entryCode} (${facts.names}) withdrew from ${categoryLabel(facts.category ?? {})}.${needsWalkovers ? ' Its unplayed matches need a bracket fix.' : pending.length ? ` Its ${pending.length} unplayed match${pending.length === 1 ? '' : 'es'} became walkover${pending.length === 1 ? '' : 's'} automatically.` : ''}${paid ? ' A refund is pending.' : ''}`,
    });
    mail?.add({
      // Refund and payment mail goes to the submitter; a partner only gets the in-app status.
      userIds: [entry.submittedBy],
      ...letter(facts, entry, `Entry withdrawn (${entry.entryCode})`, 'This entry has been withdrawn. In doubles the whole entry has ended.', [
        `Reason: ${text}`, refundLine, paid ? 'Refund status: pending' : null,
      ]),
    });
    return { updated, refund, needsWalkovers, slotReleased: !drawLocked, walkovers: pending.length, recalculated };
  }

  async function playerEntry(user, entryId, session) {
    // Only the entry submitter may cancel or withdraw; a doubles partner keeps a read-only view.
    const entry = await models.tournament_registrations.findOne({ _id: entryId, submittedBy: user._id }).session(session ?? null).lean();
    if (!entry) fail(404, 'NOT_FOUND', 'Entry not found');
    return entry;
  }

  return {
    info: async (user, entryId) => {
      const entry = await playerEntry(user, entryId);
      const { tournament, category } = await entryFacts(entry);
      const deadline = withdrawalDeadline(tournament);
      const beforeCutoff = !deadline || now() < deadline;
      const schedulePublished = Boolean(tournament.schedulePublishedAt);
      const withdrawable = WITHDRAWABLE_STATUSES.includes(entry.status) && WITHDRAWAL_TOURNAMENT_STATUSES.includes(tournament.status) && !schedulePublished;
      const pendingRequest = entry.withdrawalRequest?.status === 'pending';
      return {
        status: entry.status, refundStatus: entry.refundStatus ?? null,
        cutoff: deadline, cutoffSource: tournament.payment?.withdrawalCutoff ? 'withdrawal_cutoff' : 'tournament_start',
        schedulePublished,
        beforeCutoff, paid: isPaid(entry), amount: entry.amount ?? 0, currency: entry.currency ?? 'PHP',
        refundPolicyText: tournament.payment?.refundPolicyText ?? '',
        drawLocked: category?.drawStatus === 'locked',
        unplayedMatches: (await unplayedMatches(models, entry._id)).length,
        mode: !withdrawable ? 'none' : pendingRequest ? 'pending_request' : beforeCutoff ? 'withdraw' : 'request',
        request: entry.withdrawalRequest ?? null,
        reasons: CANCEL_REASONS,
      };
    },

    withdraw: async (user, entryId, { reason, note }) => {
      const mail = mailQueue();
      const result = await connection.transaction(async session => {
        const entry = await playerEntry(user, entryId, session);
        if (!WITHDRAWABLE_STATUSES.includes(entry.status)) fail(409, 'CONFLICT', 'Only active or payment-submitted entries can be withdrawn here');
        const facts = await entryFacts(entry, session);
        if (!WITHDRAWAL_TOURNAMENT_STATUSES.includes(facts.tournament.status)) fail(409, 'CONFLICT', 'This tournament no longer accepts withdrawals');
        if (facts.tournament.schedulePublishedAt) fail(409, 'CONFLICT', 'The schedule is published; entries can no longer be withdrawn');
        const deadline = withdrawalDeadline(facts.tournament);
        if (deadline && now() >= deadline) {
          if (entry.withdrawalRequest?.status === 'pending') fail(409, 'CONFLICT', 'A withdrawal request is already waiting for the organizer');
          const at = now();
          const requested = await models.tournament_registrations.updateOne(
            { _id: entry._id, status: entry.status, 'withdrawalRequest.status': { $ne: 'pending' } },
            { $set: { withdrawalRequest: {
              status: 'pending', reason, note: note ?? '', requestedBy: user._id, requestedAt: at,
              decidedBy: null, decidedAt: null, decisionNote: '',
            } } },
            { session, runValidators: true },
          );
          if (!requested.modifiedCount) fail(409, 'CONFLICT', 'The entry changed; reload and try again');
          const text = reasonText(reason, note);
          await audit(models, session, [{
            actorId: user._id, targetId: entry._id, targetType: 'registration', action: 'withdrawal_requested', reason: text,
            before: { withdrawalRequest: entry.withdrawalRequest ?? null }, after: { status: 'pending', reason, cutoff: deadline },
          }]);
          await notifyAll(models, session, await managerIds(models, entry.tournamentId, session), {
            title: 'Withdrawal request', tournamentId: entry.tournamentId, registrationId: entry._id,
            actionUrl: '/organizer/registrations?tab=withdrawals',
            message: `${entry.entryCode} (${facts.names}) asks to withdraw after the cutoff: ${text}.`,
          });
          await notifyAll(models, session, entry.playerIds, {
            title: 'Withdrawal request sent', tournamentId: entry.tournamentId, registrationId: entry._id,
            message: `The withdrawal cutoff for ${facts.tournament.name} has passed. Your request for ${entry.entryCode} was sent to the organizer.`,
          });
          return { mode: 'request', status: entry.status };
        }
        const outcome = await performWithdrawal(session, entry, user, { source: 'withdrawal', reason, note, beforeCutoff: true }, mail);
        return {
          mode: 'withdrawn', status: 'withdrawn', refundStatus: outcome.updated.refundStatus ?? null,
          needsWalkoverConfirmation: outcome.needsWalkovers, slotReleased: outcome.slotReleased,
          walkovers: outcome.walkovers, recalculated: outcome.recalculated,
        };
      });
      const conflicts = result.recalculated ? await afterRecalculation(models, result.recalculated) : [];
      await mail.send();
      return { ...result, conflicts };
    },

    list: async (user, query) => {
      const tournamentIds = isAdmin(user) ? null : (await models.tournament_organizers.find({
        userId: user._id, status: { $ne: 'revoked' },
      }).select('tournamentId').lean()).map(link => link.tournamentId);
      if (query.tournamentId && tournamentIds && !tournamentIds.some(tid => sameId(tid, query.tournamentId))) {
        fail(403, 'FORBIDDEN', 'This tournament is outside your account scope');
      }
      const scope = query.tournamentId ? { tournamentId: query.tournamentId } : tournamentIds ? { tournamentId: { $in: tournamentIds } } : {};
      const filter = query.view === 'requests'
        ? { ...scope, 'withdrawalRequest.status': 'pending' }
        : { ...scope, withdrawal: { $exists: true } };
      const [rows, total, requestCount] = await Promise.all([
        models.tournament_registrations.find(filter).sort({ updatedAt: -1, _id: -1 })
          .skip((query.page - 1) * query.limit).limit(query.limit).lean(),
        models.tournament_registrations.countDocuments(filter),
        models.tournament_registrations.countDocuments({ ...scope, 'withdrawalRequest.status': 'pending' }),
      ]);
      const [users, categories, tournaments, pendingMatches] = await Promise.all([
        models.users.find({ _id: { $in: rows.flatMap(row => row.playerIds) } }).select('profile').lean(),
        models.tournament_categories.find({ _id: { $in: rows.map(row => row.categoryId) } }).lean(),
        models.tournaments.find({ _id: { $in: rows.map(row => row.tournamentId) } }).select('name payment startsAt').lean(),
        Promise.all(rows.map(row => unplayedMatches(models, row._id))),
      ]);
      const userById = new Map(users.map(item => [String(item._id), item]));
      return {
        data: rows.map((row, index) => {
          const category = categories.find(item => sameId(item._id, row.categoryId));
          const tournament = tournaments.find(item => sameId(item._id, row.tournamentId));
          const unplayed = pendingMatches[index];
          return {
            id: String(row._id), entryCode: row.entryCode ?? '', status: row.status,
            names: row.playerIds.map(playerId => displayName(userById.get(String(playerId)))).join(' / '),
            team: row.teamName || 'None', category: categoryLabel(category ?? {}),
            tournament: tournament?.name ?? '', tournamentId: String(row.tournamentId),
            refundStatus: row.refundStatus ?? null,
            withdrawal: row.withdrawal ? { ...row.withdrawal, reasonLabel: CANCEL_REASONS[row.withdrawal.reason] ?? row.withdrawal.reason } : null,
            request: row.withdrawalRequest ? { ...row.withdrawalRequest, reasonLabel: CANCEL_REASONS[row.withdrawalRequest.reason] ?? row.withdrawalRequest.reason } : null,
            drawLocked: category?.drawStatus === 'locked',
            needsWalkovers: row.status === 'withdrawn' && category?.drawStatus === 'locked'
              && !row.withdrawal?.walkoversConfirmedAt && unplayed.length > 0,
            unplayedMatches: unplayed.map(describe),
          };
        }),
        meta: { page: query.page, limit: query.limit, total, requestCount },
      };
    },

    decideRequest: async (user, entryId, { action, note }) => {
      const mail = mailQueue();
      const result = await connection.transaction(async session => {
        const entry = await models.tournament_registrations.findOne({ _id: entryId }).session(session).lean();
        if (!entry) fail(404, 'NOT_FOUND', 'Entry not found');
        await tournamentAccess(models, user, entry.tournamentId);
        if (entry.withdrawalRequest?.status !== 'pending') fail(409, 'CONFLICT', 'This withdrawal request was already decided');
        const decided = {
          'withdrawalRequest.status': action === 'approve' ? 'approved' : 'denied',
          'withdrawalRequest.decidedBy': user._id, 'withdrawalRequest.decidedAt': now(),
          'withdrawalRequest.decisionNote': note ?? '',
        };
        if (action === 'approve') {
          const outcome = await performWithdrawal(session, entry, user, {
            source: 'withdrawal_request', reason: entry.withdrawalRequest.reason, note: entry.withdrawalRequest.note,
            beforeCutoff: false, extraFilter: { 'withdrawalRequest.status': 'pending' }, extraSet: decided,
          }, mail);
          await audit(models, session, [{
            actorId: user._id, targetId: entry._id, targetType: 'registration', action: 'withdrawal_request_approved',
            reason: note || 'Approved by organizer', before: { request: 'pending' }, after: { request: 'approved' },
          }]);
          return { status: 'withdrawn', refundStatus: outcome.updated.refundStatus ?? null, needsWalkoverConfirmation: outcome.needsWalkovers, walkovers: outcome.walkovers, recalculated: outcome.recalculated };
        }
        const denied = await models.tournament_registrations.updateOne(
          { _id: entry._id, 'withdrawalRequest.status': 'pending' }, { $set: decided }, { session },
        );
        if (!denied.modifiedCount) fail(409, 'CONFLICT', 'This withdrawal request was already decided');
        const facts = await entryFacts(entry, session);
        await audit(models, session, [{
          actorId: user._id, targetId: entry._id, targetType: 'registration', action: 'withdrawal_request_denied',
          reason: note || 'Denied by organizer', before: { request: 'pending' }, after: { request: 'denied' },
        }]);
        await notifyAll(models, session, entry.playerIds, {
          title: 'Withdrawal request denied', tournamentId: entry.tournamentId, registrationId: entry._id,
          message: `The organizer denied the withdrawal request for ${entry.entryCode}.${note ? ` Note: ${note}` : ''} Your entry stays active.`,
        });
        mail.add({ userIds: entry.playerIds, ...letter(facts, entry, `Withdrawal request denied (${entry.entryCode})`, 'The organizer denied your withdrawal request. Your entry stays active.', [], note) });
        return { status: entry.status, request: 'denied' };
      });
      const conflicts = result.recalculated ? await afterRecalculation(models, result.recalculated) : [];
      await mail.send();
      return { ...result, conflicts };
    },

    confirmWalkovers: async () => {
      fail(403, 'FORBIDDEN', 'Walkovers are recorded automatically when an entry withdraws. No manual confirmation is needed.');
    },

    lateEntry: async (user, entryId, { action, reason, note, confirm = false }) => {
      const entry = await models.tournament_registrations.findById(entryId).lean();
      if (!entry) fail(404, 'NOT_FOUND', 'Entry not found');
      await tournamentAccess(models, user, entry.tournamentId);
      const category = await models.tournament_categories.findById(entry.categoryId).lean();
      if (entry.status !== 'active' || category?.drawStatus !== 'locked') fail(409, 'CONFLICT', 'Only active entries of a locked draw can be handled as late entries');
      if (await models.matches.exists({ registrationIds: entry._id })) fail(409, 'CONFLICT', 'This entry is already in the draw');
      if (action === 'reset_draw') {
        const scored = (await models.matches.find({ categoryId: category._id }).lean()).filter(matchHasProgress);
        if (scored.length) fail(409, 'DRAW_HAS_SCORES', `The draw cannot be reset: ${scored.length} match${scored.length === 1 ? ' has' : 'es have'} a score or result.`);
        const result = await createDrawsService(models, connection).reset(user, entry.tournamentId, category._id, {
          drawRevision: category.drawRevision ?? 0, confirm,
        });
        recordAudit(user, entry._id, 'late_entry_draw_reset', { drawStatus: 'locked' }, { drawStatus: null, entryId: entry._id });
        return { action, ...result };
      }
      const mail = mailQueue();
      const result = await connection.transaction(async session => {
        const facts = await entryFacts(entry, session);
        const text = reasonText(reason ?? 'other', note || 'Paid after the draw was locked; not added to the draw');
        const at = now();
        const updated = await models.tournament_registrations.findOneAndUpdate(
          { _id: entry._id, status: 'active' },
          { $set: { status: 'cancelled', cancelledAt: at, cancelReason: text, refundStatus: 'refund_pending' } },
          { new: true, session },
        ).lean();
        if (!updated) fail(409, 'CONFLICT', 'The entry changed; reload and try again');
        const refund = await queueRefund(session, entry, { source: 'late_entry', reasonText: text, requestedBy: user._id });
        await audit(models, session, [
          {
            actorId: user._id, targetId: entry._id, targetType: 'registration', action: 'late_entry_left_out', reason: text,
            before: { status: 'active' }, after: { status: 'cancelled', refundStatus: 'refund_pending' },
          },
          ...(refund ? [{ actorId: user._id, targetId: refund._id, targetType: 'refund', action: 'refund_queued', reason: text, before: null, after: { amount: refund.amount, source: 'late_entry' } }] : []),
        ]);
        await notifyAll(models, session, entry.playerIds, {
          title: 'Entry not added to the draw', tournamentId: entry.tournamentId, registrationId: entry._id,
          message: `${entry.entryCode} was paid after the ${categoryLabel(category)} draw was locked, so it was left out. A refund is pending.`,
        });
        mail.add({ userIds: entry.playerIds, ...letter(facts, entry, `Entry not added to the draw (${entry.entryCode})`, 'Your payment arrived after the draw was locked, so the organizer left this entry out of the draw. A refund is pending.', [`Refund status: pending`, `Amount: ${formatMoney(entry.amount, entry.currency ?? 'PHP')}`], note) });
        return { action, status: 'cancelled', refundStatus: 'refund_pending' };
      });
      await mail.send();
      return result;
    },

    /**
     * Manager cancels an approved entry before the tournament day. Paid entries are refunded
     * only while the draw is still open; once the draw is locked (brackets final, after the
     * payment deadline) there is no refund, and the entry's unplayed matches become walkovers
     * right away so it leaves the bracket.
     */
    organizerCancel: async (user, entryId, { reason, confirm = false }) => {
      const entry = await models.tournament_registrations.findById(entryId).lean();
      if (!entry) fail(404, 'NOT_FOUND', 'Entry not found');
      await tournamentAccess(models, user, entry.tournamentId);
      if (!ORGANIZER_CANCELLABLE_STATUSES.includes(entry.status)) fail(409, 'CONFLICT', 'Only approved, payment-submitted or active entries can be cancelled here');
      const facts = await entryFacts(entry);
      if (!WITHDRAWAL_TOURNAMENT_STATUSES.includes(facts.tournament.status)) fail(409, 'CONFLICT', 'This tournament no longer accepts entry changes');
      if (!organizerCanCancel(entry, facts.tournament, now())) fail(409, 'CANCELLATION_CLOSED', 'Entries can only be cancelled before the tournament day');
      if (await models.matches.exists({ registrationIds: entry._id, status: 'live' })) {
        fail(409, 'CONFLICT', 'This entry has a match in progress');
      }
      const drawLocked = facts.category?.drawStatus === 'locked';
      const paid = isPaid(entry);
      const refund = paid && !drawLocked;
      const inDraw = Boolean(await models.matches.exists({ registrationIds: entry._id }));
      const walkovers = drawLocked && inDraw ? (await unplayedMatches(models, entry._id)).length : 0;
      if (!confirm) {
        const money = formatMoney(entry.amount, entry.currency ?? 'PHP');
        fail(409, 'CONFIRMATION_REQUIRED', [
          `Cancel ${entry.entryCode || 'this entry'} (${facts.names})?`,
          refund ? `${money} goes to the refund queue.` : paid ? `The draw is locked, so no refund is given for the ${money} paid.` : 'The entry is unpaid, so there is nothing to refund.',
          walkovers ? `${walkovers} unplayed match${walkovers === 1 ? ' becomes a walkover' : 'es become walkovers'} for the opponents.` : null,
          inDraw && !drawLocked ? 'The draft draw still lists this entry; regenerate it afterwards.' : null,
        ].filter(Boolean).join(' '), { refund, paid, drawLocked, walkovers, amount: entry.amount ?? 0 });
      }
      const mail = mailQueue();
      const at = now();
      const outcome = await connection.transaction(async session => {
        const updated = await models.tournament_registrations.findOneAndUpdate(
          { _id: entry._id, status: entry.status },
          { $set: {
            status: 'cancelled', cancelledAt: at, cancelReason: reason,
            refundStatus: refund ? 'refund_pending' : null,
            withdrawal: {
              at, by: user._id, reason: 'other', note: reason, beforeCutoff: true, drawLocked, byOrganizer: true,
              walkoversConfirmedAt: drawLocked && inDraw ? at : null, walkoversConfirmedBy: drawLocked && inDraw ? user._id : null,
            },
          } },
          { new: true, runValidators: true, session },
        ).lean();
        if (!updated) fail(409, 'CONFLICT', 'The entry changed; reload and try again');
        const queued = refund ? await queueRefund(session, entry, { source: 'organizer_cancelled', reasonText: reason, requestedBy: user._id }) : null;
        await audit(models, session, [
          {
            actorId: user._id, targetId: entry._id, targetType: 'registration', action: 'entry_cancelled_by_organizer', reason,
            before: { status: entry.status, refundStatus: entry.refundStatus ?? null },
            after: { status: 'cancelled', refundStatus: updated.refundStatus ?? null, drawLocked, walkovers },
          },
          ...(queued ? [{
            actorId: user._id, targetId: queued._id, targetType: 'refund', action: 'refund_queued', reason,
            before: null, after: { registrationId: entry._id, amount: queued.amount, source: 'organizer_cancelled' },
          }] : []),
        ]);
        const refundLine = refund ? 'A refund is pending under the refund policy.' : paid ? 'The draw was already final, so no refund is given.' : '';
        await notifyAll(models, session, entry.playerIds, {
          title: 'Entry cancelled by the organizer', tournamentId: entry.tournamentId, registrationId: entry._id,
          message: `${entry.entryCode || 'Your entry'} (${facts.tournament.name}) was cancelled by the organizer: ${reason}. ${refundLine}`.trim(),
        });
        mail.add({
          userIds: entry.playerIds,
          ...letter(facts, entry, `Entry cancelled (${entry.entryCode || facts.tournament.name})`, 'The organizer cancelled this entry.', [
            `Reason: ${reason}`, refund ? 'Refund status: pending' : paid ? 'Refund: none (the draw was already final)' : null,
          ]),
        });
        const recalculated = drawLocked && inDraw && entry.categoryId
          ? await recalculateCategory(models, session, entry.categoryId, { mode: 'skip', actorId: user._id, at })
          : null;
        return { updated, recalculated };
      });
      const conflicts = outcome.recalculated ? await afterRecalculation(models, outcome.recalculated) : [];
      await mail.send();
      return {
        status: 'cancelled', refundStatus: outcome.updated.refundStatus ?? null, refund, walkovers,
        regenerateDraw: inDraw && !drawLocked, conflicts,
      };
    },

    reopenRegistration: async (user, tournamentId, input) => reopenRegistration(user, tournamentId, input),
    postpone: async (user, tournamentId, input) => changeTournamentStatus(user, tournamentId, 'postponed', input),
    cancel: async (user, tournamentId, input) => changeTournamentStatus(user, tournamentId, 'cancelled', input),

    /**
     * Organizer cancels one category of a live tournament (e.g. insufficient entries).
     * Live entries in the category end; paid ones join the refund queue. The draw must
     * still be unlocked and no matches may be scheduled yet.
     */
    cancelCategory: async (user, tournamentId, categoryId, { reason = '', confirm = false } = {}) => {
      const tournament = await tournamentAccess(models, user, tournamentId);
      if (!['open', 'closed', 'ongoing'].includes(tournament.status)) {
        fail(409, 'CONFLICT', 'Categories can only be cancelled while the tournament is live');
      }
      const category = await models.tournament_categories.findOne({ _id: categoryId, tournamentId: tournament._id }).lean();
      if (!category) fail(404, 'NOT_FOUND', 'Category not found');
      if (category.status === 'cancelled') fail(409, 'CONFLICT', 'This category is already cancelled');
      if (category.drawStatus === 'locked') fail(409, 'CONFLICT', 'Locked draw categories cannot be cancelled');
      const trimmed = String(reason ?? '').trim();
      if (!trimmed) fail(422, 'VALIDATION_ERROR', 'State the reason for cancelling this category');
      if (tournament.schedulePublishedAt && await models.matches.exists({ categoryId: category._id })) {
        fail(409, 'CONFLICT', 'This category already has scheduled matches');
      }
      const paidEntries = await models.tournament_registrations.find({
        tournamentId: tournament._id, categoryId: category._id, status: { $in: PAID_STATUSES },
      }).lean();
      if (!confirm) {
        fail(409, 'CONFIRMATION_REQUIRED', `Cancelling ends every entry in this category. ${paidEntries.length} paid entr${paidEntries.length === 1 ? 'y moves' : 'ies move'} to the refund queue.`, {
          paidEntries: paidEntries.length,
          toRefund: paidEntries.reduce((sum, entry) => sum + Number(entry.amount ?? 0), 0),
        });
      }
      const mail = mailQueue();
      const at = now();
      const result = await connection.transaction(async session => {
        const updated = await models.tournament_categories.findOneAndUpdate(
          { _id: category._id, status: { $ne: 'cancelled' }, drawStatus: { $ne: 'locked' } },
          { $set: { status: 'cancelled', cancellationReason: trimmed, cancelledAt: at } },
          { new: true, runValidators: true, session },
        ).lean();
        if (!updated) fail(409, 'CONFLICT', 'The category changed; reload and try again');
        let refunds = 0;
        for (const entry of paidEntries) {
          const changed = await models.tournament_registrations.updateOne(
            { _id: entry._id, status: entry.status },
            { $set: {
              status: 'cancelled', cancelledAt: at,
              cancelReason: `Category cancelled: ${trimmed}`, refundStatus: 'refund_pending',
            } },
            { session },
          );
          if (!changed.modifiedCount) fail(409, 'CONFLICT', 'An entry changed during cancellation; retry');
          if (await queueRefund(session, entry, { source: 'category_cancelled', reasonText: trimmed, requestedBy: user._id })) refunds += 1;
        }
        const unpaid = await models.tournament_registrations.updateMany(
          { tournamentId: tournament._id, categoryId: category._id, status: { $in: UNPAID_LIVE_STATUSES } },
          { $set: { status: 'cancelled', cancelledAt: at, cancelReason: `Category cancelled: ${trimmed}` } },
          { session },
        );
        const cancelledEntries = paidEntries.length + unpaid.modifiedCount;
        const affected = await models.tournament_registrations.find({
          tournamentId: tournament._id, categoryId: category._id, cancelledAt: at,
        }).select('playerIds entryCode').session(session).lean();
        const playerIds = [...new Set(affected.flatMap(entry => entry.playerIds).map(String))];
        await notifyAll(models, session, playerIds, {
          tournamentId: tournament._id,
          title: 'Category cancelled',
          message: `${tournament.name} · ${categoryLabel(category)} was cancelled by the organizer: ${trimmed}.${refunds ? ` ${refunds} paid entr${refunds === 1 ? 'y is' : 'ies are'} queued for refund under the refund policy.` : ''}`,
        });
        await audit(models, session, [{
          actorId: user._id, targetId: category._id, targetType: 'tournament_category', action: 'category_cancelled', reason: trimmed,
          before: { status: category.status ?? 'active' },
          after: { status: 'cancelled', cancelledEntries, refunds },
        }]);
        mail.add({
          userIds: playerIds,
          ...buildNoticeEmail({
            subject: 'Category cancelled',
            intro: `The organizer cancelled a category. Paid entries are queued for a refund under the refund policy; the organizer will record each refund.`,
            tournamentName: tournament.name,
            details: [`Category: ${categoryLabel(category)}`, `Reason: ${trimmed}`, tournament.payment?.refundPolicyText ? `Refund policy: ${tournament.payment.refundPolicyText}` : null],
            contactPerson: tournament.contactPerson ?? {}, link: `/player/tournaments/${tournament._id}`,
          }),
        });
        const regenerateDraw = Boolean(await models.matches.exists({ categoryId: category._id }).session(session));
        return { category: updated, cancelledEntries, refunds, regenerateDraw };
      });
      await mail.send();
      return { status: 'cancelled', ...result };
    },
  };

  function recordAudit(user, targetId, action, before, after) {
    models.admin_audit.create([{ actorId: user._id, targetId, targetType: 'registration', action, reason: action.replaceAll('_', ' '), before: json(before), after: json(after) }]).catch(() => {});
  }

  /**
   * Reopens entries with a new closing time on a closed tournament, or an open one whose deadline passed.
   * Blocked once a draw is locked or the schedule is published, because new entries could not be placed.
   */
  async function reopenRegistration(user, tournamentId, { registrationClosesAt }) {
    const tournament = await tournamentAccess(models, user, tournamentId);
    const at = now();
    const closesAt = new Date(registrationClosesAt);
    if (!['open', 'closed'].includes(tournament.status)) {
      fail(409, 'CONFLICT', `Registration cannot reopen on a ${tournament.status} tournament`);
    }
    if (tournament.status === 'open' && tournament.registrationClosesAt && at <= new Date(tournament.registrationClosesAt)) {
      fail(409, 'CONFLICT', 'Registration is already open');
    }
    if (closesAt <= at) fail(422, 'VALIDATION_ERROR', 'Choose a closing time in the future');
    if (tournament.startsAt && closesAt >= new Date(tournament.startsAt)) {
      fail(422, 'VALIDATION_ERROR', 'Registration must close before play starts');
    }
    if (tournament.schedulePublishedAt) {
      fail(409, 'SCHEDULE_PUBLISHED', 'The schedule is published, so new entries cannot be added. Postpone the tournament first.');
    }
    if (await models.tournament_categories.exists({ tournamentId: tournament._id, drawStatus: 'locked' })) {
      fail(409, 'DRAW_LOCKED', 'A category draw is locked, so new entries cannot be placed in it.');
    }
    // registrationWindow needs an opening time that has passed; keep the original one when it has.
    const opensAt = tournament.registrationOpensAt && new Date(tournament.registrationOpensAt) <= at
      ? tournament.registrationOpensAt : at;
    const updated = await connection.transaction(async session => {
      const changed = await models.tournaments.findOneAndUpdate(
        { _id: tournament._id, status: tournament.status, registrationClosesAt: tournament.registrationClosesAt ?? null },
        { $set: { status: 'open', registrationOpensAt: opensAt, registrationClosesAt: closesAt } },
        { new: true, runValidators: true, session },
      ).lean();
      if (!changed) fail(409, 'CONFLICT', 'Tournament changed; reload and retry');
      await audit(models, session, [{
        actorId: user._id, targetId: tournament._id, targetType: 'tournament', action: 'tournament_registration_reopened',
        before: { status: tournament.status, registrationClosesAt: tournament.registrationClosesAt ?? null },
        after: { status: 'open', registrationClosesAt: closesAt },
      }]);
      return changed;
    });
    // Same audience as publishing: every player may want to enter.
    await notifyUsers(models, { roles: 'player' }, {
      type: 'tournament', title: 'Registration reopened',
      message: `${tournament.name} is open for registration again until ${formatManilaDate(closesAt)} (Manila).`,
      related: { tournamentId: tournament._id }, actionUrl: `/player/tournaments/${tournament._id}`,
    }).catch(() => {});
    return { status: updated.status, registrationOpensAt: updated.registrationOpensAt, registrationClosesAt: updated.registrationClosesAt };
  }

  /**
   * Postponed: new dates, entries stay, schedule unpublished, court blocks released, everyone notified.
   * Cancelled: entries end, paid entries go to the refund queue, blocks released, schedule unpublished.
   */
  async function changeTournamentStatus(user, tournamentId, nextStatus, { startsAt, endsAt, reason = '', confirm = false } = {}) {
    const tournament = await tournamentAccess(models, user, tournamentId);
    const allowed = nextStatus === 'postponed' ? ['open', 'closed', 'ongoing'] : ['draft', 'open', 'closed', 'ongoing', 'postponed'];
    if (!allowed.includes(tournament.status)) fail(409, 'CONFLICT', `Cannot change a ${tournament.status} tournament to ${nextStatus}`);
    if (nextStatus === 'postponed') {
      if (!startsAt || !endsAt) fail(422, 'VALIDATION_ERROR', 'Set the new start and end dates');
      if (new Date(endsAt) < new Date(startsAt)) fail(422, 'VALIDATION_ERROR', 'The new end date must be after the start date');
    }
    if (await models.matches.exists({ tournamentId, status: 'live' })) fail(409, 'CONFLICT', 'A match is live. Finish or record it first.');
    const paidEntries = nextStatus === 'cancelled'
      ? await models.tournament_registrations.find({ tournamentId, status: { $in: PAID_STATUSES } }).lean()
      : [];
    if (nextStatus === 'cancelled' && !confirm) {
      fail(409, 'CONFIRMATION_REQUIRED', `Cancelling ends every entry. ${paidEntries.length} paid entr${paidEntries.length === 1 ? 'y moves' : 'ies move'} to the refund queue. Court blocks are released and the schedule is unpublished.`, {
        paidEntries: paidEntries.length,
        toRefund: paidEntries.reduce((sum, entry) => sum + Number(entry.amount ?? 0), 0),
      });
    }
    const mail = mailQueue();
    const at = now();
    const result = await connection.transaction(async session => {
      const set = nextStatus === 'postponed'
        ? {
          status: 'postponed', postponedAt: at, startsAt: new Date(startsAt), endsAt: new Date(endsAt),
          postponement: {
            previousStartsAt: tournament.startsAt ?? null, previousEndsAt: tournament.endsAt ?? null,
            startsAt: new Date(startsAt), endsAt: new Date(endsAt), reason, by: user._id,
          },
          schedulePublishedAt: null,
        }
        : { status: 'cancelled', cancelledAt: at, cancellationReason: reason, schedulePublishedAt: null };
      const updated = await models.tournaments.findOneAndUpdate(
        { _id: tournament._id, status: tournament.status },
        { $set: set, $inc: { scheduleRevision: 1 } }, { new: true, runValidators: true, session },
      ).lean();
      if (!updated) fail(409, 'CONFLICT', 'Tournament changed; reload and retry');
      const releasedBlocks = await releaseTournamentCourtBlocks(models, tournament._id, session);
      let refunds = 0;
      let cancelledEntries = 0;
      if (nextStatus === 'cancelled') {
        for (const entry of paidEntries) {
          const changed = await models.tournament_registrations.updateOne(
            { _id: entry._id, status: entry.status },
            { $set: { status: 'cancelled', cancelledAt: at, cancelReason: 'Tournament cancelled', refundStatus: 'refund_pending' } },
            { session },
          );
          if (!changed.modifiedCount) fail(409, 'CONFLICT', 'An entry changed during cancellation; retry');
          if (await queueRefund(session, entry, { source: 'tournament_cancelled', reasonText: reason || 'Tournament cancelled', requestedBy: user._id })) refunds += 1;
        }
        const unpaid = await models.tournament_registrations.updateMany(
          { tournamentId, status: { $in: UNPAID_LIVE_STATUSES } },
          { $set: { status: 'cancelled', cancelledAt: at, cancelReason: 'Tournament cancelled' } }, { session },
        );
        cancelledEntries = paidEntries.length + unpaid.modifiedCount;
      }
      const entries = await models.tournament_registrations.find({
        tournamentId,
        $or: [{ status: { $in: [...LIVE_ENTRY_STATUSES, 'withdrawn', 'disqualified'] } }, { cancelledAt: at }],
      }).select('playerIds').session(session).lean();
      const playerIds = [...new Set(entries.flatMap(entry => entry.playerIds).map(String))];
      const when = nextStatus === 'postponed' ? `New dates: ${formatManilaDate(startsAt)} – ${formatManilaDate(endsAt)} (Manila).` : '';
      await notifyAll(models, session, playerIds, {
        type: 'schedule_change', tournamentId, actionUrl: `/player/tournaments/${tournamentId}`,
        title: nextStatus === 'postponed' ? 'Tournament postponed' : 'Tournament cancelled',
        message: nextStatus === 'postponed'
          ? `${tournament.name} is postponed. ${when} Your entry stays; a new schedule will be published.${reason ? ` Reason: ${reason}` : ''}`
          : `${tournament.name} is cancelled.${reason ? ` Reason: ${reason}.` : ''} Paid entries are queued for refund under the refund policy.`,
      });
      await audit(models, session, [{
        actorId: user._id, targetId: tournament._id, targetType: 'tournament', action: `tournament_${nextStatus}`, reason: reason || nextStatus,
        before: { status: tournament.status, startsAt: tournament.startsAt ?? null, endsAt: tournament.endsAt ?? null, schedulePublishedAt: tournament.schedulePublishedAt ?? null },
        after: { status: nextStatus, startsAt: updated.startsAt ?? null, endsAt: updated.endsAt ?? null, releasedBlocks, refunds, cancelledEntries },
      }]);
      mail.add({
        userIds: playerIds,
        ...buildNoticeEmail({
          subject: nextStatus === 'postponed' ? 'Tournament postponed' : 'Tournament cancelled',
          intro: nextStatus === 'postponed'
            ? `The tournament is postponed. Your entry stays. ${when}`
            : 'The tournament is cancelled. Paid entries are queued for a refund under the refund policy; the organizer will record each refund.',
          tournamentName: tournament.name, details: [reason ? `Reason: ${reason}` : null, tournament.payment?.refundPolicyText && nextStatus === 'cancelled' ? `Refund policy: ${tournament.payment.refundPolicyText}` : null],
          contactPerson: tournament.contactPerson ?? {}, link: `/player/tournaments/${tournamentId}`,
        }),
      });
      return { status: nextStatus, releasedBlocks, refunds, cancelledEntries, startsAt: updated.startsAt, endsAt: updated.endsAt };
    });
    await mail.send();
    return result;
  }
}
