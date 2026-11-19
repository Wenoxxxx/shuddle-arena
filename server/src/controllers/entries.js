import { playerName } from '../../../shared/player-name.mjs';
import mongoose from 'mongoose';
import { z } from 'zod';
import { fail, get, sameId } from '../utils/http.js';
import { id } from '../validators/common.js';
import {
  registrationWindow, slotCount, requiredProfileBlock, sexBlock, ageBlock, documentBlock,
  duplicateBlock, assertNoBlock, notifyPlayer, notifyManagers, expirePartnerInvites,
  LIVE_ENTRY_STATUSES, CANCELLABLE_STATUSES,
} from '../services/entries.js';
import { recordActivity } from '../services/activity.js';
import { ageOn } from '../services/age.js';
import { CANCEL_REASONS } from '../validators/entries.js';
import { paymentWindowBlock, runDuePaymentJobs, PAYMENT_REJECTION_REASONS } from '../services/tournament-payments.js';

const CATEGORY_FIELDS = '_id type gender ageGroup levelLabel entryFee slotLimit requiresBirthCert';
const TOURNAMENT_FIELDS = 'name status startsAt endsAt registrationClosesAt perPlayerCategoryLimit payment contactPerson';

const ARCHIVABLE_STATUSES = ['cancelled', 'withdrawn'];
// A pending refund keeps the entry visible so the player can follow it to the end.
const canArchive = entry => ARCHIVABLE_STATUSES.includes(entry.status) && entry.refundStatus !== 'refund_pending';

function asObject(value) {
  return value?.toObject ? value.toObject() : value;
}

function objectIds(values) {
  return [...new Set(values.filter(value => value && mongoose.isValidObjectId(String(value))).map(String))];
}

const displayName = user => playerName(user?.profile)
  || user?.email || 'Player';

function userSummary(user) {
  if (!user) return null;
  return {
    id: String(user._id),
    firstName: user.profile?.firstName ?? '',
    lastName: user.profile?.lastName ?? '',
    name: playerName(user.profile),
    idStatus: user.profile?.idStatus ?? 'unverified',
    managed: user.managed === true,
    managedRelationship: user.managedRelationship ?? null,
  };
}

async function enteredCategoryCounts(models, userId, tournamentIds) {
  if (tournamentIds.length === 0) return new Map();
  const rows = await models.tournament_registrations.aggregate([
    { $match: {
      tournamentId: { $in: tournamentIds.map(value => new mongoose.Types.ObjectId(String(value))) },
      playerIds: new mongoose.Types.ObjectId(String(userId)),
      status: { $in: LIVE_ENTRY_STATUSES },
    } },
    { $group: { _id: { tournamentId: '$tournamentId', categoryId: '$categoryId' } } },
    { $group: { _id: '$_id.tournamentId', count: { $sum: 1 } } },
  ]);
  return new Map(rows.map(row => [String(row._id), row.count]));
}

async function presentEntries(models, entries, viewerId) {
  const items = entries.map(asObject);
  const categoryIds = objectIds(items.map(entry => entry.categoryId));
  const tournamentIds = objectIds(items.map(entry => entry.tournamentId));
  const userIds = objectIds(items.flatMap(entry => [
    ...(entry.playerIds ?? []),
    entry.partnerId,
    entry.submittedBy,
  ]));

  const [categories, tournaments, users, counts] = await Promise.all([
    models.tournament_categories.find({ _id: { $in: categoryIds } }).select(CATEGORY_FIELDS).lean(),
    models.tournaments.find({ _id: { $in: tournamentIds } }).select(TOURNAMENT_FIELDS).lean(),
    models.users.find({ _id: { $in: userIds } }).select('profile managed managedBy managedRelationship').lean(),
    enteredCategoryCounts(models, viewerId, tournamentIds),
  ]);
  const categoryById = new Map(categories.map(category => [String(category._id), category]));
  const tournamentById = new Map(tournaments.map(tournament => [String(tournament._id), tournament]));
  const usersById = new Map(users.map(user => [String(user._id), user]));
  const payments = await models.payments.find({
    registrationId: { $in: objectIds(items.map(entry => entry._id)) }, type: 'tournament',
  }).sort({ createdAt: -1 })
    .select('registrationId status rejectionReason rejectionNote submittedAt createdAt').lean();
  const latestPayment = new Map();
  for (const payment of payments) {
    if (!latestPayment.has(String(payment.registrationId))) latestPayment.set(String(payment.registrationId), payment);
  }

  return items.map(entry => {
    const category = categoryById.get(String(entry.categoryId)) ?? null;
    const tournament = tournamentById.get(String(entry.tournamentId)) ?? null;
    const partner = entry.partnerId ? usersById.get(String(entry.partnerId)) : null;
    const submitter = entry.submittedBy ? usersById.get(String(entry.submittedBy)) : null;
    const latest = latestPayment.get(String(entry._id));
    const isSubmitter = sameId(entry.submittedBy, viewerId);
    const partnerOwned = Boolean(partner?.managed && sameId(partner.managedBy, viewerId));
    return {
      ...entry,
      category,
      tournament: tournament ? {
        ...tournament,
        enteredCategoryCount: counts.get(String(tournament._id)) ?? 0,
      } : null,
      players: (entry.playerIds ?? []).map(playerId => userSummary(usersById.get(String(playerId)))).filter(Boolean),
      submitter: userSummary(submitter),
      partner: partner ? {
        ...userSummary(partner),
        status: entry.partnerStatus,
        expiresAt: entry.partnerExpiresAt,
      } : null,
      canCancel: isSubmitter
        && CANCELLABLE_STATUSES.includes(entry.status)
        && !(entry.status === 'approved' && entry.paymentStatus !== 'unpaid'),
      canRespond: (sameId(entry.partnerId, viewerId) || partnerOwned) && entry.status === 'pending_partner',
      canWithdraw: isSubmitter
        && ['active', 'payment_submitted'].includes(entry.status) && entry.withdrawalRequest?.status !== 'pending',
      canPay: isSubmitter && !paymentWindowBlock(entry),
      paymentHandledBy: !isSubmitter && entry.submittedBy
        ? userSummary(submitter)?.name || 'the entry submitter'
        : '',
      canArchive: canArchive(entry),
      payment: latest ? {
        status: latest.status,
        rejectionReason: PAYMENT_REJECTION_REASONS[latest.rejectionReason] ?? '',
        rejectionNote: latest.rejectionNote ?? '',
        submittedAt: latest.submittedAt ?? latest.createdAt,
      } : null,
    };
  });
}

/** Request handlers for player tournament entries and partner invites. */
export function createEntriesController(models, connection, config) {
  return {
    createEntry: async (req, res) => {
      if (!req.user.roles.includes('player')) fail(403, 'FORBIDDEN', 'Only player accounts can enter tournaments');
      // Overdue approvals must release their slots before capacity is counted.
      await runDuePaymentJobs({ models, config });
      const tournament = await get(models.tournaments, req.params.id);
      assertNoBlock(registrationWindow(tournament), 'REGISTRATION_CLOSED');

      const category = await models.tournament_categories.findOne({
        _id: id.parse(req.input.categoryId), tournamentId: tournament._id,
      });
      if (!category) fail(404, 'NOT_FOUND', 'Category not found');

      let entrant = req.user;
      if (req.input.playerId && !sameId(req.input.playerId, req.user._id)) {
        entrant = await models.users.findOne({
          _id: id.parse(req.input.playerId), managed: true, managedBy: req.user._id, status: 'active',
        });
        if (!entrant) fail(403, 'FORBIDDEN', 'You can only register yourself or a player you manage');
      }

      const players = [entrant];
      let partner = null;
      let partnerNeedsInvite = false;
      let partnerCoveredBySubmitter = false;
      if (category.type === 'doubles') {
        if (!req.input.partnerId) fail(422, 'VALIDATION_ERROR', 'Select a partner account for doubles');
        if (sameId(req.input.partnerId, entrant._id)) fail(409, 'ENTRY_BLOCKED', 'You cannot be your own partner');
        partner = await models.users.findOne({
          _id: id.parse(req.input.partnerId), status: 'active', roles: 'player',
        });
        if (!partner) fail(404, 'NOT_FOUND', 'Partner player account not found');
        players.push(partner);
        partnerCoveredBySubmitter = Boolean(partner.managed && sameId(partner.managedBy, req.user._id));
        // A managed player run by the same representative needs no invite; anyone else must accept.
        partnerNeedsInvite = !partnerCoveredBySubmitter;
      } else if (req.input.partnerId) {
        fail(422, 'VALIDATION_ERROR', 'Singles entries do not take a partner');
      }

      const profileProblem = requiredProfileBlock(players);
      assertNoBlock(profileProblem, 'PROFILE_INCOMPLETE');
      assertNoBlock(sexBlock(category, players), 'INELIGIBLE');
      assertNoBlock(ageBlock(category, players), 'INELIGIBLE');
      assertNoBlock(await documentBlock(models, category, players), 'MISSING_DOCUMENT');
      assertNoBlock(await duplicateBlock(models, category, players), 'DUPLICATE_ENTRY');

      const now = new Date();
      const ttlHours = config.PARTNER_INVITE_TTL_HOURS ?? 48;
      const entryFields = {
        tournamentId: tournament._id, categoryId: category._id,
        playerIds: players.map(player => player._id),
        registeredBy: req.user._id, submittedBy: req.user._id,
        amount: category.entryFee, currency: 'PHP', paymentStatus: 'unpaid',
        teamName: (req.input.teamName ?? entrant.profile?.team ?? '').trim() || 'None',
        status: category.type === 'doubles' && partnerNeedsInvite ? 'pending_partner' : 'submitted',
        submittedAt: now,
      };
      if (category.type === 'doubles') {
        entryFields.partnerId = partner._id;
        entryFields.partnerStatus = partnerNeedsInvite ? 'pending' : 'accepted';
        if (partnerNeedsInvite) {
          entryFields.partnerInvitedAt = now;
          entryFields.partnerExpiresAt = new Date(now.getTime() + ttlHours * 3600000);
        }
      }

      const saved = await connection.transaction(async session => {
        if (await slotCount(models, category._id, session) >= category.slotLimit) {
          fail(409, 'CATEGORY_FULL', 'This category is already full');
        }
        const [created] = await models.tournament_registrations.create([entryFields], { session });
        if (category.type === 'singles' || partnerCoveredBySubmitter) {
          return models.tournament_registrations.findOneAndUpdate(
            { _id: created._id },
            { $set: { status: 'under_review' } },
            { new: true, session },
          );
        }
        return created;
      });

      if (partnerNeedsInvite && partner) {
        await notifyPlayer(models, {
          userId: partner._id,
          title: 'Doubles partner invite',
          message: partner.managed
            ? `${playerName(req.user.profile)} registered ${displayName(entrant)} with ${displayName(partner)} for ${tournament.name}. Accept or decline from My entries.`
            : `${playerName(req.user.profile)} invited you to enter ${tournament.name}. Accept or decline from My entries.`,
          registrationId: saved._id, tournamentId: tournament._id,
        });
      }
      recordActivity(models, {
        actorId: req.user._id, targetId: saved._id,
        targetType: 'registration', action: 'entry_submitted',
      });
      const [entry] = await presentEntries(models, [saved], req.user._id);
      res.status(201).json({ data: entry });
    },

    myEntries: async (req, res) => {
      const { page, limit, entryId } = z.object({
        entryId: id.optional(),
        page: z.coerce.number().int().min(1).max(100000).default(1),
        limit: z.coerce.number().int().min(1).max(100).default(20),
      }).parse(req.query);
      const managedIds = await models.users.distinct('_id', {
        managed: true, managedBy: req.user._id, status: 'active',
      });
      const involved = [req.user._id, ...managedIds];
      await expirePartnerInvites(models, { $or: [{ submittedBy: { $in: involved } }, { partnerId: { $in: involved } }] });
      await runDuePaymentJobs({ models, config });

      const filter = {
        $or: [{ submittedBy: { $in: involved } }, { playerIds: { $in: involved } }],
        playerHiddenBy: { $ne: req.user._id },
        ...(entryId && { _id: entryId }),
      };
      const [entries, total] = await Promise.all([
        models.tournament_registrations.find(filter).sort({ createdAt: -1, _id: -1 })
          .skip((page - 1) * limit).limit(limit).lean(),
        models.tournament_registrations.countDocuments(filter),
      ]);
      const data = await presentEntries(models, entries, req.user._id);
      const enteredCategoryCountsByTournament = Object.fromEntries(data
        .filter(entry => entry.tournament)
        .map(entry => [String(entry.tournament._id), entry.tournament.enteredCategoryCount]));
      res.json({ data, meta: { page, limit, total, enteredCategoryCounts: enteredCategoryCountsByTournament } });
    },

    respondPartner: async (req, res) => {
      const managedIds = await models.users.distinct('_id', {
        managed: true, managedBy: req.user._id, status: 'active',
      });
      const involved = [req.user._id, ...managedIds];
      await expirePartnerInvites(models, { _id: req.params.id, partnerId: { $in: involved } });
      const entry = await models.tournament_registrations.findOne({
        _id: id.parse(req.params.id), partnerId: { $in: involved }, status: 'pending_partner',
      });
      if (!entry) fail(404, 'NOT_FOUND', 'Partner invite not found or no longer pending');
      if (!sameId(entry.partnerId, req.user._id)) {
        const partner = await models.users.findById(entry.partnerId).select('managed managedBy').lean();
        if (!partner?.managed || !sameId(partner.managedBy, req.user._id)) {
          fail(403, 'FORBIDDEN', 'This partner invite belongs to another account');
        }
      }

      const now = new Date();
      if (entry.partnerExpiresAt && entry.partnerExpiresAt <= now) {
        await models.tournament_registrations.updateOne(
          { _id: entry._id, status: 'pending_partner' },
          { $set: {
            status: 'cancelled', partnerStatus: 'expired', cancelledAt: now,
            cancelReason: 'Partner invite expired',
          } },
        );
        fail(409, 'INVITE_EXPIRED', 'This partner invite has expired');
      }

      const accepting = req.input.action === 'accept';
      const updated = await models.tournament_registrations.findOneAndUpdate(
        { _id: entry._id, status: 'pending_partner' },
        { $set: {
          status: accepting ? 'under_review' : 'cancelled',
          partnerStatus: accepting ? 'accepted' : 'declined',
          partnerRespondedAt: now,
          ...(accepting ? {} : { cancelledAt: now, cancelReason: 'Partner declined the invite' }),
        } },
        { new: true },
      );
      if (!updated) fail(409, 'CONFLICT', 'The invite changed; reload and try again');
      await notifyPlayer(models, {
        userId: updated.submittedBy,
        title: accepting ? 'Partner accepted your entry' : 'Partner declined your entry',
        message: accepting
          ? 'Your doubles entry is now under review.'
          : 'Your doubles entry was cancelled because your partner declined.',
        registrationId: updated._id, tournamentId: updated.tournamentId,
      });
      recordActivity(models, {
        actorId: req.user._id, targetId: updated._id,
        targetType: 'registration', action: accepting ? 'partner_accepted' : 'partner_declined',
      });
      const [view] = await presentEntries(models, [updated], req.user._id);
      res.json({ data: view });
    },

    cancelEntry: async (req, res) => {
      const entry = await models.tournament_registrations.findOne({
        _id: id.parse(req.params.id), submittedBy: req.user._id,
      });
      if (!entry) fail(404, 'NOT_FOUND', 'Entry not found');
      if (!CANCELLABLE_STATUSES.includes(entry.status)) {
        fail(409, 'CONFLICT', 'This entry can no longer be cancelled');
      }
      const tournament = await models.tournaments.findById(entry.tournamentId)
        .select('name payment').lean();
      if (!tournament) fail(404, 'NOT_FOUND', 'Tournament not found');
      if (entry.status === 'approved' && entry.paymentStatus !== 'unpaid') {
        const policy = tournament.payment?.refundPolicyText;
        fail(409, 'CANCELLATION_NOT_ALLOWED', policy
          ? `This entry is already paid. Cancellations and refunds follow the tournament policy: ${policy}`
          : 'This entry is already paid. Contact the tournament organizer about the refund policy.');
      }

      const now = new Date();
      const reasonText = [CANCEL_REASONS[req.input.reason], req.input.note].filter(Boolean).join(' — ');
      const updated = await models.tournament_registrations.findOneAndUpdate(
        { _id: entry._id, status: { $in: CANCELLABLE_STATUSES }, paymentStatus: 'unpaid' },
        { $set: {
          status: 'cancelled', cancelledAt: now, cancelReason: reasonText,
          ...(entry.status === 'pending_partner' ? { partnerStatus: 'cancelled' } : {}),
        } },
        { new: true },
      );
      if (!updated) fail(409, 'CONFLICT', 'The entry changed; reload and try again');

      if (entry.status === 'pending_partner' && entry.partnerId) {
        await notifyPlayer(models, {
          userId: entry.partnerId,
          title: 'Partner invite cancelled',
          message: 'The player who invited you cancelled the doubles entry.',
          registrationId: updated._id, tournamentId: updated.tournamentId,
        });
      } else if (entry.partnerId) {
        await notifyPlayer(models, {
          userId: entry.partnerId,
          title: 'Doubles entry cancelled',
          message: `The doubles entry for ${tournament.name} was cancelled: ${reasonText}.`,
          registrationId: updated._id, tournamentId: updated.tournamentId,
        });
      }
      const cancellingPlayer = playerName(req.user.profile)
        || req.user.email;
      await notifyManagers(models, {
        tournamentId: entry.tournamentId,
        title: 'Entry cancelled',
        message: `${cancellingPlayer} cancelled their entry for ${tournament.name}. Reason: ${reasonText}. The slot is released.`,
        registrationId: updated._id,
      });
      recordActivity(models, {
        actorId: req.user._id, targetId: updated._id,
        targetType: 'registration', action: 'entry_cancelled',
        reason: reasonText,
        before: JSON.stringify({ status: entry.status }),
        after: JSON.stringify({ status: 'cancelled' }),
      });
      const [view] = await presentEntries(models, [updated], req.user._id);
      res.json({ data: view });
    },

    /** Remove an ended entry from this player's list only; the record, refunds and audit stay. */
    archiveEntry: async (req, res) => {
      const entry = await models.tournament_registrations.findOne({
        _id: id.parse(req.params.id), $or: [{ submittedBy: req.user._id }, { playerIds: req.user._id }],
      }).lean();
      if (!entry) fail(404, 'NOT_FOUND', 'Entry not found');
      if (!ARCHIVABLE_STATUSES.includes(entry.status)) fail(409, 'CONFLICT', 'Only cancelled or withdrawn entries can be removed');
      if (entry.refundStatus === 'refund_pending') fail(409, 'REFUND_PENDING', 'This entry has a pending refund. Remove it after the refund is recorded.');
      const updated = await models.tournament_registrations.updateOne(
        { _id: entry._id, status: { $in: ARCHIVABLE_STATUSES }, refundStatus: { $ne: 'refund_pending' } },
        { $addToSet: { playerHiddenBy: req.user._id } },
      );
      if (!updated.matchedCount) fail(409, 'CONFLICT', 'This entry changed; reload and try again');
      if (updated.modifiedCount) {
        recordActivity(models, {
          actorId: req.user._id, targetId: entry._id, targetType: 'registration',
          action: 'ended_entry_hidden_by_player', reason: 'Player removed an ended entry from My entries',
        });
      }
      res.json({ data: { id: String(entry._id), hidden: true } });
    },

    partnerSearch: async (req, res) => {
      const { q } = z.object({ q: z.string().trim().min(1).max(100) }).parse(req.query);
      const terms = q.split(/\s+/).map(term => ({ $regex: term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' }));
      const managedIds = await models.users.distinct('_id', {
        managed: true, managedBy: req.user._id, status: 'active',
      });
      const players = await models.users.find({
        _id: { $ne: req.user._id },
        status: 'active', roles: 'player',
        $and: terms.map(regex => ({ $or: [{ 'profile.firstName': regex }, { 'profile.lastName': regex }, { 'profile.suffix': regex }] })),
      }).select('profile managed managedBy').sort({ 'profile.lastName': 1, 'profile.firstName': 1 }).limit(20).lean();
      res.json({ data: players.map(player => {
        const owned = managedIds.some(value => sameId(value, player._id));
        if (player.managed && !owned) {
          // Another account's managed player: keep the surname abbreviated.
          const last = String(player.profile?.lastName ?? '').trim();
          return {
            id: String(player._id),
            name: playerName({ ...player.profile, lastName: last && `${last[0]}.` }),
            managed: true,
            ownedByMe: false,
            age: ageOn(player.profile?.birthdate),
            ageGroup: null,
          };
        }
        return {
          ...userSummary(player),
          ownedByMe: owned,
          age: ageOn(player.profile?.birthdate),
          ageGroup: null,
        };
      }) });
    },
  };
}
