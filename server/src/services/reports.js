import { playerName } from '../../../shared/player-name.mjs';
// Organizer dashboard, per-tournament reports, CSV exports and the read-only
// tournament audit log. Every query is scoped to tournaments the manager runs.
// Exports never contain documents, ID images or payment proofs, and every export
// is written to the audit log.

import mongoose from 'mongoose';
import { isAdmin, sameId } from '../utils/http.js';
import { tournamentAccess } from '../middleware/authorization.js';
import { categoryLabel } from './results.js';
import { detectScheduleConflicts } from './scheduling.js';
import { manilaDateTime, manilaDayKey } from './manila-time.js';
import { redactJsonText } from '../utils/redact.js';
import { tournamentRefundFilter, withEntries } from './refunds.js';

const AWAITING = ['submitted', 'under_review'];
const CONFIRMED_PAYMENT = ['paid', 'refunded', 'partially_refunded'];
const displayName = user => playerName(user?.profile) || 'Player';
const oid = value => new mongoose.Types.ObjectId(String(value));
const manila = value => value ? new Intl.DateTimeFormat('en-PH', { timeZone: 'Asia/Manila', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) : '';

/** CSV cell: quoted, and spreadsheet formulas neutralised. */
export function csvCell(value) {
  let text = value == null ? '' : String(value);
  if (/^[\s\uFEFF]*[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}
export const toCsv = (header, rows) => [header, ...rows].map(row => row.map(csvCell).join(',')).join('\r\n');

export function createReportsService(models) {
  async function managedTournamentIds(user) {
    if (isAdmin(user)) return (await models.tournaments.find({}).select('_id').lean()).map(item => item._id);
    const links = await models.tournament_organizers.find({ userId: user._id, status: { $ne: 'revoked' } }).select('tournamentId').lean();
    return links.map(link => link.tournamentId);
  }

  async function entryNames(entries) {
    const users = await models.users.find({ _id: { $in: entries.flatMap(entry => entry.playerIds) } })
      .select('email profile.firstName profile.lastName profile.suffix profile.phone profile.team').lean();
    const byId = new Map(users.map(user => [String(user._id), user]));
    return entry => entry.playerIds.map(playerId => byId.get(String(playerId))).filter(Boolean);
  }

  async function logExport(user, tournament, kind, rows) {
    await models.admin_audit.create([{
      actorId: user._id, targetId: tournament._id, targetType: 'tournament', action: `export_${kind}`,
      reason: `${kind} CSV export`, after: JSON.stringify({ rows, format: 'csv' }),
    }]);
  }

  return {
    dashboard: async user => {
      const ids = await managedTournamentIds(user);
      const scope = { tournamentId: { $in: ids } };
      const today = manilaDayKey(new Date());
      const dayStart = manilaDateTime(today, '00:00');
      const dayEnd = new Date(+dayStart + 86400000);
      const [tournaments, awaiting, toVerify, refundsPending, requests, liveMatches, todayMatches] = await Promise.all([
        models.tournaments.find({ _id: { $in: ids } }).sort({ startsAt: -1 }).limit(50)
          .select('name status startsAt endsAt schedulePublishedAt').lean(),
        models.tournament_registrations.countDocuments({ ...scope, status: { $in: AWAITING } }),
        models.tournament_registrations.countDocuments({ ...scope, status: 'payment_submitted' }),
        tournamentRefundFilter(models, scope).then(filter => models.refunds.aggregate([{ $match: { ...filter, status: 'pending' } }, { $group: { _id: null, count: { $sum: 1 }, amount: { $sum: '$amount' } } }])),
        models.tournament_registrations.countDocuments({ ...scope, 'withdrawalRequest.status': 'pending' }),
        models.matches.countDocuments({ ...scope, status: 'live' }),
        models.matches.find({ ...scope, status: { $in: ['scheduled', 'live'] }, scheduledAt: { $gte: dayStart, $lt: dayEnd } })
          .sort({ scheduledAt: 1 }).limit(10).lean(),
      ]);
      const entries = await models.tournament_registrations.find({ _id: { $in: todayMatches.flatMap(match => [match.entryA, match.entryB]).filter(Boolean) } })
        .select('playerIds teamName').lean();
      const playersOf = await entryNames(entries);
      const courts = await models.tournament_courts.find(scope).select('tournamentId courtListingId name').lean();
      const conflictCounts = [];
      for (const tournament of tournaments.filter(item => ['open', 'closed', 'ongoing'].includes(item.status))) {
        const [matches, tournamentCourts] = await Promise.all([
          models.matches.find({ tournamentId: tournament._id, scheduledAt: { $type: 'date' } }).lean(),
          models.tournament_courts.find({ tournamentId: tournament._id }).lean(),
        ]);
        if (!matches.length) continue;
        const full = await models.tournaments.findById(tournament._id).lean();
        const conflicts = await detectScheduleConflicts(models, tournament._id, matches, tournamentCourts, full);
        if (conflicts.length) conflictCounts.push({ tournamentId: String(tournament._id), name: tournament.name, conflicts: conflicts.length });
      }
      const entryLabel = entryId => {
        const entry = entries.find(item => sameId(item._id, entryId));
        return entry ? playersOf(entry).map(displayName).join(' / ') : null;
      };
      return {
        counts: {
          registrationsAwaiting: awaiting, paymentsToVerify: toVerify,
          refundsPending: refundsPending[0]?.count ?? 0, refundsPendingAmount: refundsPending[0]?.amount ?? 0,
          withdrawalRequests: requests, liveMatches,
          scheduleConflicts: conflictCounts.reduce((sum, item) => sum + item.conflicts, 0),
        },
        conflicts: conflictCounts,
        today: todayMatches.map(match => ({
          id: String(match._id), tournamentId: String(match.tournamentId),
          tournament: tournaments.find(item => sameId(item._id, match.tournamentId))?.name ?? '',
          round: match.round, status: match.status, scheduledAt: match.scheduledAt,
          court: courts.find(court => sameId(court.courtListingId ?? court._id, match.courtId))?.name ?? 'Court',
          sides: [entryLabel(match.entryA) ?? match.labelA ?? 'TBD', entryLabel(match.entryB) ?? match.labelB ?? 'TBD'],
        })),
        tournaments: tournaments.map(item => ({
          id: String(item._id), name: item.name, status: item.status, startsAt: item.startsAt ?? null, endsAt: item.endsAt ?? null,
          schedulePublished: Boolean(item.schedulePublishedAt),
        })),
      };
    },

    report: async (user, tournamentId) => {
      const tournament = await tournamentAccess(models, user, tournamentId);
      const tid = oid(tournamentId);
      const [categories, byStatus, refunds, matches, registrations] = await Promise.all([
        models.tournament_categories.find({ tournamentId: tid }).sort({ createdAt: 1, _id: 1 }).lean(),
        models.tournament_registrations.aggregate([
          { $match: { tournamentId: tid } },
          { $group: { _id: { categoryId: '$categoryId', status: '$status' }, count: { $sum: 1 } } },
        ]),
        tournamentRefundFilter(models, { tournamentId: tid }).then(filter => models.refunds.find(filter).lean()).then(rows => withEntries(models, rows)),
        models.matches.find({ tournamentId: tid, status: { $ne: 'bye' } }).select('categoryId status scheduledAt outcomeType').lean(),
        models.tournament_registrations.find({ tournamentId: tid }).select('_id categoryId status amount').lean(),
      ]);
      const payments = await models.payments.find({
        type: 'tournament', registrationId: { $in: registrations.map(entry => entry._id) },
      }).select('registrationId amount status confirmedAt').lean();
      const registrationCategory = new Map(registrations.map(entry => [String(entry._id), String(entry.categoryId)]));
      const confirmed = payments.filter(payment => registrationCategory.has(String(payment.registrationId))
        && (payment.confirmedAt || CONFIRMED_PAYMENT.includes(payment.status)));
      const rows = categories.map(category => {
        const key = String(category._id);
        const statuses = Object.fromEntries(byStatus.filter(row => String(row._id.categoryId) === key).map(row => [row._id.status, row.count]));
        const collected = confirmed.filter(payment => registrationCategory.get(String(payment.registrationId)) === key)
          .reduce((sum, payment) => sum + Number(payment.amount ?? 0), 0);
        const categoryRefunds = refunds.filter(refund => String(refund.categoryId) === key);
        const refunded = categoryRefunds.filter(refund => refund.status === 'refunded').reduce((sum, refund) => sum + Number(refund.refundedAmount ?? 0), 0);
        const categoryMatches = matches.filter(match => String(match.categoryId) === key);
        const entriesIn = registrations.filter(entry => String(entry.categoryId) === key);
        return {
          id: key, label: categoryLabel(category), drawStatus: category.drawStatus ?? null,
          registrations: statuses,
          paid: statuses.active ?? 0, toVerify: statuses.payment_submitted ?? 0, unpaid: statuses.approved ?? 0,
          collected, refunded, net: collected - refunded,
          unpaidAmount: entriesIn.filter(entry => entry.status === 'approved').reduce((sum, entry) => sum + Number(entry.amount ?? 0), 0),
          refunds: {
            pending: categoryRefunds.filter(refund => refund.status === 'pending').length,
            refunded: categoryRefunds.filter(refund => refund.status === 'refunded').length,
            denied: categoryRefunds.filter(refund => refund.status === 'denied').length,
          },
          matches: {
            total: categoryMatches.length,
            scheduled: categoryMatches.filter(match => match.scheduledAt).length,
            completed: categoryMatches.filter(match => ['completed', 'walkover'].includes(match.status)).length,
          },
          completed: Boolean(category.results?.completedAt),
        };
      });
      const sum = key => rows.reduce((total, row) => total + row[key], 0);
      return {
        tournament: { id: String(tournament._id), name: tournament.name, status: tournament.status, schedulePublishedAt: tournament.schedulePublishedAt ?? null },
        categories: rows,
        totals: {
          collected: sum('collected'), refunded: sum('refunded'), net: sum('net'), unpaidAmount: sum('unpaidAmount'),
          paid: sum('paid'), unpaid: sum('unpaid'), toVerify: sum('toVerify'),
          refundsPending: refunds.filter(refund => refund.status === 'pending').length,
          refundsPendingAmount: refunds.filter(refund => refund.status === 'pending').reduce((total, refund) => total + Number(refund.amount ?? 0), 0),
          matches: matches.length,
          matchesScheduled: matches.filter(match => match.scheduledAt).length,
          matchesCompleted: matches.filter(match => ['completed', 'walkover'].includes(match.status)).length,
          categoriesCompleted: rows.filter(row => row.completed).length,
        },
      };
    },

    exportCsv: async (user, tournamentId, kind) => {
      const tournament = await tournamentAccess(models, user, tournamentId);
      const tid = oid(tournamentId);
      const categories = await models.tournament_categories.find({ tournamentId: tid }).lean();
      const labelOf = id => categoryLabel(categories.find(item => sameId(item._id, id)) ?? {});
      let header;
      let rows;
      if (kind === 'masterlist') {
        const entries = await models.tournament_registrations.find({ tournamentId: tid, status: 'active' }).sort({ categoryId: 1, entryCode: 1 }).lean();
        const playersOf = await entryNames(entries);
        header = ['Entry code', 'Players', 'Category', 'Team', 'Payment status', 'Contact numbers', 'Emails'];
        rows = entries.map(entry => {
          const players = playersOf(entry);
          return [
            entry.entryCode ?? '', players.map(displayName).join(' / '), labelOf(entry.categoryId), entry.teamName || 'None',
            entry.paymentStatus ?? '', players.map(player => player.profile?.phone ?? '').join(' / '), players.map(player => player.email ?? '').join(' / '),
          ];
        });
      } else if (kind === 'payments') {
        const entries = await models.tournament_registrations.find({ tournamentId: tid, status: { $nin: ['pending_partner', 'submitted', 'under_review', 'rejected'] } }).lean();
        const [payments, refunds, playersOf] = await Promise.all([
          models.payments.find({ type: 'tournament', registrationId: { $in: entries.map(entry => entry._id) } }).sort({ createdAt: -1 }).lean(),
          tournamentRefundFilter(models, { tournamentId: tid }).then(filter => models.refunds.find(filter).lean()),
          entryNames(entries),
        ]);
        header = ['Entry code', 'Players', 'Category', 'Entry status', 'Amount', 'Payment status', 'Method', 'Reference', 'Submitted (Manila)', 'Confirmed (Manila)', 'Refund status', 'Refunded amount', 'Refund reference'];
        rows = entries.map(entry => {
          const payment = payments.find(item => sameId(item.registrationId, entry._id));
          const refund = refunds.find(item => sameId(item.registrationId, entry._id));
          return [
            entry.entryCode ?? '', playersOf(entry).map(displayName).join(' / '), labelOf(entry.categoryId), entry.status,
            entry.amount ?? '', payment?.status ?? 'none', payment?.method ?? '', payment?.providerReference ?? '',
            manila(payment?.submittedAt), manila(payment?.confirmedAt), refund?.status ?? '', refund?.refundedAmount ?? '', refund?.reference ?? '',
          ];
        });
      } else {
        const matches = await models.matches.find({ tournamentId: tid, status: { $in: ['completed', 'walkover'] } })
          .sort({ categoryId: 1, stage: -1, groupKey: 1, roundNo: 1, position: 1 }).lean();
        const entries = await models.tournament_registrations.find({ _id: { $in: matches.flatMap(match => [match.entryA, match.entryB]).filter(Boolean) } }).lean();
        const playersOf = await entryNames(entries);
        const name = id => {
          const entry = entries.find(item => sameId(item._id, id));
          return entry ? playersOf(entry).map(displayName).join(' / ') : '';
        };
        const team = id => entries.find(item => sameId(item._id, id))?.teamName || 'None';
        header = ['Type', 'Category', 'Round / place', 'Game', 'Side A', 'Team A', 'Side B', 'Team B', 'Scores', 'Outcome', 'Winner'];
        rows = [
          ...categories.flatMap(category => (category.results?.placementOrder ?? []).map(item => [
            'placement', categoryLabel(category), item.rank, '', item.name, item.team, '', '', '', '', '',
          ])),
          ...matches.map(match => [
            'match', labelOf(match.categoryId), match.round, match.gameNumber ? `G${match.gameNumber}` : '',
            name(match.entryA), team(match.entryA), name(match.entryB), team(match.entryB),
            (match.score?.sets ?? []).map(game => `${game.a}-${game.b}`).join(' '), match.outcomeType ?? '', name(match.winnerRegistrationId),
          ]),
        ];
      }
      await logExport(user, tournament, kind, rows.length);
      const slug = String(tournament.name).replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase() || 'tournament';
      return { filename: `${slug}-${kind}-${manilaDayKey(new Date())}.csv`, csv: `\uFEFF${toCsv(header, rows)}`, rows: rows.length };
    },

    audit: async (user, tournamentId, query) => {
      await tournamentAccess(models, user, tournamentId);
      const tid = oid(tournamentId);
      const [categories, registrations, matches, refunds, courts, assignments] = await Promise.all([
        models.tournament_categories.find({ tournamentId: tid }).select('_id').lean(),
        models.tournament_registrations.find({ tournamentId: tid }).select('_id').lean(),
        models.matches.find({ tournamentId: tid }).select('_id').lean(),
        tournamentRefundFilter(models, { tournamentId: tid }).then(filter => models.refunds.find(filter).select('_id').lean()),
        models.tournament_courts.find({ tournamentId: tid }).select('_id').lean(),
        models.umpire_assignments.find({ tournamentId: tid }).select('_id').lean(),
      ]);
      const payments = await models.payments.find({ registrationId: { $in: registrations.map(item => item._id) } }).select('_id').lean();
      const targetIds = [tid, ...[categories, registrations, matches, refunds, courts, assignments, payments].flat().map(item => item._id)];
      const filter = { targetId: { $in: targetIds } };
      if (query.targetType) filter.targetType = query.targetType;
      if (query.action) filter.action = new RegExp(query.action.replace(/[^a-z0-9_]/gi, ''), 'i');
      const [rows, total] = await Promise.all([
        models.admin_audit.find(filter).sort({ createdAt: -1, _id: -1 }).skip((query.page - 1) * query.limit).limit(query.limit).lean(),
        models.admin_audit.countDocuments(filter),
      ]);
      const actors = await models.users.find({ _id: { $in: rows.map(row => row.actorId).filter(Boolean) } }).select('profile.firstName profile.lastName profile.suffix').lean();
      const clip = raw => {
        const value = redactJsonText(raw);
        return value && value.length > 600 ? `${value.slice(0, 600)}…` : value ?? '';
      };
      return {
        data: rows.map(row => ({
          id: String(row._id), at: row.createdAt, action: row.action, targetType: row.targetType, reason: row.reason ?? '',
          actor: row.actorId ? displayName(actors.find(actor => sameId(actor._id, row.actorId))) : 'System',
          before: clip(row.before), after: clip(row.after),
        })),
        meta: { page: query.page, limit: query.limit, total },
      };
    },
  };
}
