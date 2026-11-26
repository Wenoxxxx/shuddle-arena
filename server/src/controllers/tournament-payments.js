import { withoutDeletedEntries } from '../services/deleted-users.js';
import { comparePlayerNames, playerName } from '../../../shared/player-name.mjs';
import { entryDisplayParts } from '../services/entries.js';
import { z } from 'zod';
import { fail, isAdmin, sameId } from '../utils/http.js';
import { id } from '../validators/common.js';
import { tournamentAccess } from '../middleware/authorization.js';
import { recordActivity } from '../services/activity.js';
import { signedManagerDocumentToken, verifyManagerDocumentToken } from '../services/documents.js';
import { openPaymentProofStream } from '../services/payment-proofs.js';
import {
  paymentWindowBlock, runDuePaymentJobs, submitPayment, decidePayment, recordManualCashPayment, paymentTotals,
  PAYMENT_REJECTION_REASONS, OFFICIAL_LIST_STATUSES,
} from '../services/tournament-payments.js';
import { paymentSubmitFields, jerseySizeList, paymentDecision, manualPaymentInput } from '../validators/tournament-payments.js';
import { publicStatuses } from '../validators/tournaments.js';

const ENTRY_PAYMENT_STATUSES = ['approved', 'payment_submitted', 'active', 'expired'];
const BUCKET_TO_STATUS = { unpaid: 'approved', to_verify: 'payment_submitted', paid: 'active', expired: 'expired' };
const BUCKET_LABELS = { approved: 'unpaid', payment_submitted: 'to_verify', active: 'paid', expired: 'expired' };

const displayName = user => playerName(user?.profile) || user?.email || 'Player';
const categoryLabel = category => {
  if (!category) return '—';
  const gender = { mens: "Men's", womens: "Women's", mixed: 'Mixed' }[category.gender] ?? category.gender;
  const type = category.type === 'doubles' ? 'Doubles' : 'Singles';
  return [gender, type, category.ageGroup, category.levelLabel].filter(Boolean).join(' · ');
};

function parseJerseySizes(raw) {
  if (raw === undefined || raw === '') return [];
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    fail(422, 'VALIDATION_ERROR', 'Jersey sizes are not valid');
  }
  return jerseySizeList.parse(parsed);
}

/** Request handlers for entry payments, the manager Payments page, and the official players list. */
export function createTournamentPaymentsController(models, connection, config) {
  async function playerEntry(entryId, userId, { submitterOnly = false } = {}) {
    const entry = await models.tournament_registrations.findOne({
      _id: id.parse(entryId),
      ...(submitterOnly ? { submittedBy: userId } : { $or: [{ submittedBy: userId }, { playerIds: userId }] }),
    }).lean();
    if (!entry) fail(404, 'NOT_FOUND', 'Entry not found');
    return entry;
  }

  async function entryContext(entry) {
    const [tournament, category, users] = await Promise.all([
      models.tournaments.findById(entry.tournamentId).select('name payment jerseyOption contactPerson').lean(),
      models.tournament_categories.findById(entry.categoryId).select('type gender ageGroup levelLabel drawStatus').lean(),
      models.users.find({ _id: { $in: entry.playerIds } }).select('email profile').lean(),
    ]);
    return { tournament, category, users };
  }

  function presentSubmission(payment, usersById) {
    return {
      id: String(payment._id),
      status: payment.status,
      method: payment.method,
      reference: payment.providerReference ?? '',
      amount: payment.amount,
      submittedAt: payment.submittedAt ?? payment.createdAt,
      submittedBy: usersById.get(String(payment.submittedBy)) ? displayName(usersById.get(String(payment.submittedBy))) : '',
      rejectionReason: PAYMENT_REJECTION_REASONS[payment.rejectionReason] ?? '',
      rejectionNote: payment.rejectionNote ?? '',
      decidedAt: payment.confirmedAt ?? null,
      jerseySizes: (payment.jerseySizes ?? []).map(item => ({ playerId: String(item.playerId), size: item.size })),
    };
  }

  return {
    // ── Player ───────────────────────────────────────────────────────────────

    getEntryPayment: async (req, res) => {
      await runDuePaymentJobs({ models, config });
      const entry = await playerEntry(req.params.id, req.user._id);
      const { tournament, category, users } = await entryContext(entry);
      if (!tournament) fail(404, 'NOT_FOUND', 'Tournament not found');
      const usersById = new Map(users.map(user => [String(user._id), user]));
      const payments = await models.payments.find({ registrationId: entry._id, type: 'tournament' })
        .sort({ createdAt: -1 }).lean();
      const block = paymentWindowBlock(entry);
      const isSubmitter = String(entry.submittedBy) === String(req.user._id);
      const submitter = usersById.get(String(entry.submittedBy))
        ?? await models.users.findById(entry.submittedBy).select('profile email').lean();
      res.json({ data: {
        entry: {
          id: String(entry._id), entryCode: entry.entryCode ?? '', status: entry.status,
          paymentStatus: entry.paymentStatus, paymentDeadline: entry.paymentDeadline ?? null,
          amount: entry.amount, currency: entry.currency ?? 'PHP', teamName: entry.teamName ?? '',
          tournamentName: tournament.name, category: categoryLabel(category),
          players: users.map(displayName),
          handledBy: displayName(submitter),
        },
        payment: {
          gcashQrUrl: tournament.payment?.gcashQrUrl ?? '',
          bankDetails: tournament.payment?.bankDetails ?? '',
          refundPolicyText: tournament.payment?.refundPolicyText ?? '',
          paymentDeadline: tournament.payment?.paymentDeadline ?? null,
        },
        jerseyOption: Boolean(tournament.jerseyOption),
        jerseyPlayers: tournament.jerseyOption
          ? (entry.playerIds ?? []).map(playerId => ({
            playerId: String(playerId), name: displayName(usersById.get(String(playerId))),
          }))
          : [],
        canSubmit: isSubmitter && !block,
        readOnly: !isSubmitter,
        blockReason: block,
        submissions: payments.map(payment => presentSubmission(payment, usersById)),
      } });
    },

    postEntryPayment: async (req, res) => {
      await runDuePaymentJobs({ models, config });
      const entry = await playerEntry(req.params.id, req.user._id);
      if (!sameId(entry.submittedBy, req.user._id)) {
        fail(403, 'FORBIDDEN', 'Only the entry submitter can send the payment proof');
      }
      const fields = paymentSubmitFields.parse(req.body ?? {});
      const jerseySizes = parseJerseySizes(req.body?.jerseySizes);
      const { payment } = await submitPayment({
        models, connection, entry, user: req.user,
        input: { ...fields, jerseySizes }, file: req.file,
      });
      const usersById = new Map((await models.users.find({ _id: { $in: entry.playerIds } }).select('profile email').lean())
        .map(user => [String(user._id), user]));
      res.status(201).json({ data: presentSubmission(payment, usersById) });
    },

    // ── Manager ──────────────────────────────────────────────────────────────

    listOrganizerPayments: async (req, res) => {
      const query = z.object({
        page: z.coerce.number().int().min(1).max(100000).default(1),
        limit: z.coerce.number().int().min(1).max(100).default(20),
        tournamentId: id.optional(),
        categoryId: id.optional(),
        status: z.enum(Object.keys(BUCKET_TO_STATUS)).optional(),
        q: z.string().trim().max(100).optional(),
      }).parse(req.query);

      const managedIds = isAdmin(req.user)
        ? await models.tournaments.distinct('_id')
        : await models.tournament_organizers.find({ userId: req.user._id, status: { $ne: 'revoked' } }).distinct('tournamentId');
      let tournamentFilter = { $in: managedIds };
      if (query.tournamentId) {
        if (!managedIds.some(value => String(value) === query.tournamentId)) {
          fail(403, 'FORBIDDEN', 'You do not manage that tournament');
        }
        tournamentFilter = query.tournamentId;
      }
      await runDuePaymentJobs({ models, config });

      const filter = { tournamentId: tournamentFilter, status: { $in: ENTRY_PAYMENT_STATUSES } };
      if (query.status) filter.status = BUCKET_TO_STATUS[query.status];
      if (query.categoryId) filter.categoryId = query.categoryId;
      if (query.q) {
        const regex = { $regex: query.q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
        const userIds = await models.users.find({
          $or: [{ 'profile.firstName': regex }, { 'profile.lastName': regex }, { 'profile.suffix': regex }, { email: regex }],
        }).limit(200).distinct('_id');
        filter.$or = [{ entryCode: regex }, { playerIds: { $in: userIds } }];
      }

      const [entries, total, totals, categoryDocs] = await Promise.all([
        models.tournament_registrations.find(filter).sort({ _id: -1 })
          .skip((query.page - 1) * query.limit).limit(query.limit).lean(),
        models.tournament_registrations.countDocuments(filter),
        paymentTotals(models, tournamentFilter),
        models.tournament_categories.find({ tournamentId: tournamentFilter })
          .select('type gender ageGroup levelLabel').lean(),
      ]);
      const entryIds = entries.map(entry => entry._id);
      const [users, tournaments, categories, payments] = await Promise.all([
        models.users.find({ _id: { $in: entries.flatMap(entry => entry.playerIds) } }).select('email profile').lean(),
        models.tournaments.find({ _id: { $in: entries.map(entry => entry.tournamentId) } }).select('name').lean(),
        models.tournament_categories.find({ _id: { $in: entries.map(entry => entry.categoryId) } })
          .select('type gender ageGroup levelLabel').lean(),
        models.payments.find({ registrationId: { $in: entryIds }, type: 'tournament' })
          .sort({ createdAt: -1 }).select('registrationId status providerReference submittedAt createdAt').lean(),
      ]);
      const usersById = new Map(users.map(user => [String(user._id), user]));
      const tournamentById = new Map(tournaments.map(tournament => [String(tournament._id), tournament]));
      const categoryById = new Map(categories.map(category => [String(category._id), category]));
      const latestByEntry = new Map();
      for (const payment of payments) {
        if (!latestByEntry.has(String(payment.registrationId))) latestByEntry.set(String(payment.registrationId), payment);
      }

      res.json({
        data: entries.map(entry => {
          const latest = latestByEntry.get(String(entry._id));
          return {
            id: String(entry._id),
            entryCode: entry.entryCode ?? '',
            players: (entry.playerIds ?? []).map(playerId => displayName(usersById.get(String(playerId)))),
            category: categoryLabel(categoryById.get(String(entry.categoryId))),
            categoryId: String(entry.categoryId),
            tournamentName: tournamentById.get(String(entry.tournamentId))?.name ?? '',
            amount: entry.amount,
            currency: entry.currency ?? 'PHP',
            status: BUCKET_LABELS[entry.status],
            reference: latest?.providerReference ?? '',
            submittedAt: latest?.submittedAt ?? latest?.createdAt ?? null,
            paymentId: latest ? String(latest._id) : null,
          };
        }),
        meta: {
          page: query.page, limit: query.limit, total, totals: totals.summary, perCategory: totals.perCategory,
          categories: categoryDocs.map(category => ({ id: String(category._id), label: categoryLabel(category) })),
        },
      });
    },

    recordManualOrganizerPayment: async (req, res) => {
      const input = manualPaymentInput.parse(req.body ?? {});
      const entry = await models.tournament_registrations.findById(input.registrationId).lean();
      if (!entry) fail(404, 'NOT_FOUND', 'Entry not found');
      const tournament = await tournamentAccess(models, req.user, entry.tournamentId);
      const recorded = await recordManualCashPayment({
        models, connection, config, entry, actor: req.user, reference: input.reference,
      });
      res.status(201).json({ data: await presentReview(recorded.payment, recorded.entry, tournament) });
    },

    getOrganizerPayment: async (req, res) => {
      const payment = await models.payments.findOne({ _id: id.parse(req.params.paymentId), type: 'tournament' }).lean();
      if (!payment) fail(404, 'NOT_FOUND', 'Payment not found');
      const entry = await models.tournament_registrations.findById(payment.registrationId).lean();
      if (!entry) fail(404, 'NOT_FOUND', 'Entry not found');
      const tournament = await tournamentAccess(models, req.user, entry.tournamentId);
      res.json({ data: await presentReview(payment, entry, tournament) });
    },

    getOrganizerPaymentProofUrl: async (req, res) => {
      const payment = await models.payments.findOne({ _id: id.parse(req.params.paymentId), type: 'tournament' }).lean();
      if (!payment?.proofFileId) fail(404, 'NOT_FOUND', 'Payment proof not found');
      const entry = await models.tournament_registrations.findById(payment.registrationId).select('tournamentId').lean();
      await tournamentAccess(models, req.user, entry.tournamentId);
      const { token, expires } = signedManagerDocumentToken(config, {
        managerId: req.user._id, documentId: payment._id,
      });
      res.json({ data: {
        url: `/api/organizer/payments/${payment._id}/proof/content?token=${encodeURIComponent(token)}`,
        expiresAt: new Date(expires * 1000),
      } });
    },

    getOrganizerPaymentProofContent: async (req, res) => {
      const payment = await models.payments.findOne({ _id: id.parse(req.params.paymentId), type: 'tournament' }).lean();
      if (!payment?.proofFileId) fail(404, 'NOT_FOUND', 'Payment proof not found');
      const entry = await models.tournament_registrations.findById(payment.registrationId).select('tournamentId entryCode').lean();
      await tournamentAccess(models, req.user, entry.tournamentId);
      if (!verifyManagerDocumentToken(config, {
        managerId: req.user._id, documentId: payment._id, token: req.query.token,
      })) {
        fail(403, 'FORBIDDEN', 'This proof link is invalid or expired');
      }
      recordActivity(models, {
        actorId: req.user._id, targetId: payment._id, targetType: 'payment',
        action: 'payment_proof_viewed', reason: `Entry ${entry.entryCode ?? entry._id}`,
      });
      res.set({
        'Content-Type': payment.proofContentType,
        'Content-Disposition': `inline; filename="${String(payment.proofOriginalName || 'payment-proof').replace(/["\r\n]/g, '')}"`,
        'Cache-Control': 'private, no-store',
      });
      openPaymentProofStream(connection, payment.proofFileId).on('error', () => {
        if (!res.headersSent) res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Payment proof file not found' } });
        else res.destroy();
      }).pipe(res);
    },

    patchOrganizerPayment: async (req, res) => {
      const input = paymentDecision.parse(req.body ?? {});
      const payment = await models.payments.findOne({ _id: id.parse(req.params.paymentId), type: 'tournament' }).lean();
      if (!payment) fail(404, 'NOT_FOUND', 'Payment not found');
      const entry = await models.tournament_registrations.findById(payment.registrationId).lean();
      if (!entry) fail(404, 'NOT_FOUND', 'Entry not found');
      const tournament = await tournamentAccess(models, req.user, entry.tournamentId);
      await decidePayment({ models, connection, config, payment, entry, actor: req.user, input });
      const latest = await models.payments.findById(payment._id).lean();
      const refreshed = await models.tournament_registrations.findById(entry._id).lean();
      res.json({ data: await presentReview(latest, refreshed, tournament) });
    },

    // ── Official players (any signed-in player, shown only from the tournament's chosen time) ──

    getOfficialPlayers: async (req, res) => {
      const tournamentId = id.parse(req.params.id);
      const tournament = await models.tournaments.findById(tournamentId).select('name status officialPlayersFrom').lean();
      if (!tournament || !publicStatuses.includes(tournament.status)) fail(404, 'NOT_FOUND', 'Tournament not found');
      const query = z.object({
        paid: z.enum(['true', 'false']).optional(),
        categoryId: id.optional(),
        q: z.string().trim().max(100).optional(),
      }).parse(req.query);

      const isManager = isAdmin(req.user) || Boolean(await models.tournament_organizers.exists({
        tournamentId, userId: req.user._id, status: { $ne: 'revoked' },
      }));
      const visibleFrom = tournament.officialPlayersFrom ?? null;
      const visible = isManager || (visibleFrom !== null && new Date(visibleFrom) <= new Date());
      const meta = { visible, visibleFrom };
      if (!visible) return res.json({ data: [], meta });

      const filter = { tournamentId, status: query.paid === 'true' ? 'active' : { $in: OFFICIAL_LIST_STATUSES } };
      if (query.categoryId) filter.categoryId = query.categoryId;
      Object.assign(filter, await withoutDeletedEntries(models, { tournamentId }));
      const [entries, categories] = await Promise.all([
        models.tournament_registrations.find(filter).select('playerIds guests teamName teamKey categoryId').lean(),
        models.tournament_categories.find({ tournamentId }).select('type gender ageGroup levelLabel').lean(),
      ]);
      const users = await models.users.find({ _id: { $in: entries.flatMap(entry => entry.playerIds) } })
        .select('profile').lean();
      const usersById = new Map(users.map(user => [String(user._id), user]));
      const categoryById = new Map(categories.map(category => [String(category._id), category]));
      const needle = query.q?.toLowerCase();
      const rows = entries.map(entry => {
        const display = entryDisplayParts(entry, usersById);
        const players = (entry.playerIds ?? []).map(id => {
          const profile = usersById.get(String(id))?.profile;
          return { firstName: profile?.firstName ?? 'Player', lastName: profile?.lastName ?? '', suffix: profile?.suffix ?? '' };
        });
        return {
          players, names: display.name, hasGuests: display.hasGuests,
          category: categoryLabel(categoryById.get(String(entry.categoryId))),
          team: display.team,
        };
      }).filter(row => !needle
        || row.names.toLowerCase().includes(needle)
        || row.team.toLowerCase().includes(needle)
        || row.category.toLowerCase().includes(needle));
      rows.sort((left, right) => left.category.localeCompare(right.category) || comparePlayerNames(left.players[0], right.players[0]));
      res.json({ data: rows, meta });
    },
  };

  /** Review payload: proof metadata, expected vs submitted amount, decision, and entry summary. */
  async function presentReview(payment, entry, tournament) {
    const { category, users } = await entryContext(entry);
    const usersById = new Map(users.map(user => [String(user._id), user]));
    const decider = payment.confirmedBy ? await models.users.findById(payment.confirmedBy).select('profile email').lean() : null;
    const amountMismatch = Math.round(Number(payment.amount) * 100) !== Math.round(Number(entry.amount) * 100);
    const status = payment.status;
    const inDraw = category?.drawStatus === 'locked' && await models.matches.exists({
      categoryId: entry.categoryId, $or: [{ entryA: entry._id }, { entryB: entry._id }],
    });
    return {
      id: String(payment._id),
      entryId: String(entry._id),
      status: status === 'pending' ? 'to_verify' : status === 'paid' ? 'paid' : status === 'failed' ? 'rejected' : status,
      canDecide: status === 'pending' && entry.status === 'payment_submitted',
      amount: payment.amount,
      expectedAmount: entry.amount,
      amountMismatch,
      manual: payment.method === 'cash' && !payment.proofFileId,
      reference: payment.providerReference ?? '',
      method: payment.method,
      submittedAt: payment.submittedAt ?? payment.createdAt,
      submittedBy: usersById.get(String(payment.submittedBy)) ? displayName(usersById.get(String(payment.submittedBy))) : '',
      jerseySizes: (payment.jerseySizes ?? []).map(item => ({
        playerName: displayName(usersById.get(String(item.playerId))), size: item.size,
      })),
      proof: payment.proofFileId ? {
        originalName: payment.proofOriginalName ?? '', contentType: payment.proofContentType, size: payment.proofSize,
      } : null,
      decision: status === 'pending' ? null : {
        status, by: decider ? displayName(decider) : '', at: payment.confirmedAt ?? null,
        reason: PAYMENT_REJECTION_REASONS[payment.rejectionReason] ?? '',
        note: payment.rejectionNote ?? '',
      },
      entry: {
        id: String(entry._id), entryCode: entry.entryCode ?? '', status: entry.status,
        paymentDeadline: entry.paymentDeadline ?? null, teamName: entry.teamName ?? '',
        tournamentId: String(entry.tournamentId), categoryId: String(entry.categoryId),
        drawNotice: category?.drawStatus === 'locked' && !inDraw,
        tournamentName: tournament?.name ?? '', category: categoryLabel(category),
        players: users.map(displayName), jerseyOption: Boolean(tournament?.jerseyOption),
      },
    };
  }
}
