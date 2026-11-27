import { playerName } from '../../../shared/player-name.mjs';
import mongoose from 'mongoose';
import { z } from 'zod';
import { fail, get, sameId } from '../utils/http.js';
import { id } from '../validators/common.js';
import {
  registrationWindow, slotCount, requiredProfileBlock, sexBlock, ageBlock, documentBlock,
  duplicateBlock, assertNoBlock, notifyPlayer, notifyManagers, expirePartnerInvites, sendInviteReminders, sendInviteEmail, notifyInviteSides,
  LIVE_ENTRY_STATUSES, CANCELLABLE_STATUSES,
} from '../services/entries.js';
import { newInviteNonce, verifyInviteToken } from '../services/invites.js';
import { storeGuestDocument, listGuestDocuments as listGuestDocs, guestDocumentSummary, assertGuestDocumentScope } from '../services/guest-documents.js';
import { recordActivity } from '../services/activity.js';
import { resolveTeam, normalizeTeamKey } from '../services/teams.js';
import { cleanProfileFields } from '../services/profile.js';
import { identityKey } from '../services/verification.js';
import { ageEligibility, ageOn, isUnder18 } from '../services/age.js';
import { CANCEL_REASONS, partnerSearchQuery } from '../validators/entries.js';
import { paymentWindowBlock, runDuePaymentJobs, PAYMENT_REJECTION_REASONS } from '../services/tournament-payments.js';

const CATEGORY_FIELDS = '_id type gender ageGroup levelLabel entryFee slotLimit requiresBirthCert';
const TOURNAMENT_FIELDS = 'name sport status startsAt endsAt registrationClosesAt perPlayerCategoryLimit payment contactPerson schedulePublishedAt';

const ARCHIVABLE_STATUSES = ['cancelled', 'withdrawn'];
// A pending refund keeps the entry visible so the player can follow it to the end.
const canArchive = entry => ARCHIVABLE_STATUSES.includes(entry.status) && entry.refundStatus !== 'refund_pending';

function asObject(value) {
  return value?.toObject ? value.toObject() : value;
}

function objectIds(values) {
  return [...new Set(values.filter(value => value && mongoose.isValidObjectId(String(value))).map(String))];
}

function userSummary(user) {
  if (!user) return null;
  return {
    id: String(user._id),
    firstName: user.profile?.firstName ?? '',
    lastName: user.profile?.lastName ?? '',
    name: playerName(user.profile),
    idStatus: user.profile?.idStatus ?? 'unverified',
    verificationStatus: user.profile?.verificationStatus ?? 'none',
    tournamentPlayerId: user.profile?.tournamentPlayerId ?? '',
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
    entry.registrantId,
  ]));

  const [categories, tournaments, users, counts] = await Promise.all([
    models.tournament_categories.find({ _id: { $in: categoryIds } }).select(CATEGORY_FIELDS).lean(),
    models.tournaments.find({ _id: { $in: tournamentIds } }).select(TOURNAMENT_FIELDS).lean(),
    models.users.find({ _id: { $in: userIds } }).select('profile').lean(),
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
    const isPartner = entry.partnerId ? sameId(entry.partnerId, viewerId) : false;
    const registrant = entry.registrantId ? usersById.get(String(entry.registrantId)) : null;
    return {
      ...entry,
      category,
      tournament: tournament ? {
        ...tournament,
        enteredCategoryCount: counts.get(String(tournament._id)) ?? 0,
      } : null,
      players: (entry.playerIds ?? []).map(playerId => userSummary(usersById.get(String(playerId)))).filter(Boolean),
      submitter: userSummary(submitter),
      registrant: registrant ? {
        ...userSummary(registrant),
        status: entry.inviteStatus,
        expiresAt: entry.inviteExpiresAt,
      } : null,
      partner: partner ? {
        ...userSummary(partner),
        status: entry.partnerStatus,
        expiresAt: entry.partnerExpiresAt,
      } : null,
      canCancel: (isSubmitter || (isPartner && entry.status !== 'pending_partner'))
        && CANCELLABLE_STATUSES.includes(entry.status)
        && !(entry.status === 'approved' && entry.paymentStatus !== 'unpaid'),
      canRespond: (sameId(entry.partnerId, viewerId) && entry.status === 'pending_partner')
        || (sameId(entry.registrantId, viewerId) && entry.status === 'pending_invitee'),
      canWithdraw: isSubmitter
        && ['active', 'payment_submitted'].includes(entry.status) && entry.withdrawalRequest?.status !== 'pending'
        && !tournament?.schedulePublishedAt,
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
      if (category.status === 'cancelled') fail(409, 'CONFLICT', 'This category was cancelled and is no longer accepting entries');

      const entrant = req.user;
      const entrantStatus = entrant.profile?.verificationStatus ?? 'none';
      if (entrantStatus !== 'verified') {
        const message = entrantStatus === 'pending'
          ? 'Your Tournament Player verification is pending review. New entries are blocked until it is decided.'
          : entrantStatus === 'rejected'
            ? 'Your Tournament Player verification was rejected. Resubmit it before entering tournaments.'
            : 'Complete Tournament Player verification before entering tournaments.';
        fail(403, 'VERIFICATION_REQUIRED', message);
      }
      const pendingChange = await models.verification_change_requests.findOne({ userId: entrant._id, status: 'pending' }).select('_id').lean();
      if (pendingChange) {
        fail(409, 'CHANGE_REQUEST_PENDING', 'You have a pending name/sex change request. New entries are blocked until it is decided.');
      }

      // Singles may register another player; doubles always pairs the submitter with a partner.
      let registrant = entrant;
      let inviteeNeedsInvite = false;
      if (category.type === 'singles' && req.input.registrantId && !sameId(req.input.registrantId, entrant._id)) {
        if (await models.verification_change_requests.findOne({ userId: id.parse(req.input.registrantId), status: 'pending' }).select('_id').lean()) {
          fail(409, 'REGISTRANT_CHANGE_PENDING', 'The player you want to register has a pending name/sex change request. Entries are blocked until it is decided.');
        }
        registrant = await models.users.findOne({ _id: id.parse(req.input.registrantId), status: 'active', roles: 'player' });
        if (!registrant) fail(404, 'NOT_FOUND', 'Registrant player account not found');
        if ((registrant.profile?.verificationStatus ?? 'none') !== 'verified') {
          fail(409, 'REGISTRANT_NOT_VERIFIED', 'The player you want to register must be a verified Tournament Player.');
        }
        inviteeNeedsInvite = true;
      }

      const players = [registrant];
      let partner = null;
      let partnerNeedsInvite = false;
      let guest = null;
      if (category.type === 'doubles') {
        if (req.input.guests?.length) fail(422, 'VALIDATION_ERROR', 'Guest players can only be registered for singles');
        if (!req.input.partnerId) fail(422, 'VALIDATION_ERROR', 'Select a partner account for doubles');
        if (sameId(req.input.partnerId, entrant._id)) fail(409, 'ENTRY_BLOCKED', 'You cannot be your own partner');
        if (await models.verification_change_requests.findOne({ userId: id.parse(req.input.partnerId), status: 'pending' }).select('_id').lean()) {
          fail(409, 'PARTNER_CHANGE_PENDING', 'Your partner has a pending name/sex change request. Entries are blocked until it is decided.');
        }
        partner = await models.users.findOne({
          _id: id.parse(req.input.partnerId), status: 'active', roles: 'player',
        });
        if (!partner) fail(404, 'NOT_FOUND', 'Partner player account not found');
        if ((partner.profile?.verificationStatus ?? 'none') !== 'verified') {
          fail(409, 'PARTNER_NOT_VERIFIED', 'Your partner must be a verified Tournament Player before you can invite them.');
        }
        players.push(partner);
        partnerNeedsInvite = true;
      } else if (req.input.partnerId) {
        fail(422, 'VALIDATION_ERROR', 'Singles entries do not take a partner');
      } else if (req.input.guests?.length) {
        // Tournament-scoped guest: no account, no history, no notifications.
        const raw = req.input.guests[0];
        const { set: cleanedGuest } = cleanProfileFields({
          firstName: raw.firstName, lastName: raw.lastName, middleName: raw.middleName ?? '', team: raw.team ?? '',
        });
        const birthdate = raw.birthdate instanceof Date ? raw.birthdate : new Date(raw.birthdate);
        const key = identityKey({ firstName: cleanedGuest.firstName ?? raw.firstName, lastName: cleanedGuest.lastName ?? raw.lastName, birthdate });
        if (!key) fail(422, 'VALIDATION_ERROR', 'Enter the guest name and birthdate');
        if (isUnder18(birthdate) && !raw.relationship) {
          fail(422, 'VALIDATION_ERROR', 'Choose your relationship to the minor guest');
        }
        const clash = await models.users.findOne({
          $or: [
            { 'profile.verificationStatus': 'verified', 'profile.identityKey': key },
            { 'profile.verificationStatus': 'pending', 'profile.identityKey': key },
          ],
        }).select('_id').lean();
        if (clash) {
          fail(409, 'GUEST_MATCHES_ACCOUNT',
            'A player with this name and birthdate already has an account. Ask them to enter or accept the invite instead of registering as a guest.');
        }
        const sameTournamentGuest = await models.tournament_registrations.findOne({
          tournamentId: tournament._id,
          guests: { $elemMatch: { firstName: cleanedGuest.firstName ?? raw.firstName, lastName: cleanedGuest.lastName ?? raw.lastName } },
        }).select('guests').lean();
        if (sameTournamentGuest?.guests?.some(candidate =>
          identityKey({ firstName: candidate.firstName, lastName: candidate.lastName, birthdate: candidate.birthdate }) === key)) {
          fail(409, 'GUEST_ALREADY_ENTERED',
            'This guest is already entered in this tournament. Ask them to use their account, or pick another player.');
        }
        const resolvedGuestTeam = await resolveTeam(models, raw.team ?? '');
        guest = {
          firstName: cleanedGuest.firstName ?? raw.firstName,
          lastName: cleanedGuest.lastName ?? raw.lastName,
          middleName: cleanedGuest.middleName ?? '',
          suffix: raw.suffix ?? '',
          birthdate,
          sex: raw.sex,
          cityCode: raw.cityCode,
          cityName: (raw.cityName ?? '').trim(),
          teamName: resolvedGuestTeam.team,
          teamKey: resolvedGuestTeam.teamKey,
          relationship: raw.relationship ?? null,
          consentAt: new Date(),
          warningAcknowledged: true,
        };
      }

      const profileProblem = players.length ? requiredProfileBlock(players) : null;
      assertNoBlock(profileProblem, 'PROFILE_INCOMPLETE');
      const eligibilitySubjects = guest
        ? [{ profile: { firstName: guest.firstName, lastName: guest.lastName, sex: guest.sex, birthdate: guest.birthdate } }]
        : players;
      assertNoBlock(sexBlock(category, eligibilitySubjects), 'INELIGIBLE');
      assertNoBlock(ageBlock(category, eligibilitySubjects), 'INELIGIBLE');
      assertNoBlock(await documentBlock(models, category, players), 'MISSING_DOCUMENT');
      if (!guest) {
        assertNoBlock(await duplicateBlock(models, category, players), 'DUPLICATE_ENTRY');
      }

      const now = new Date();
      const ttlHours = config.PARTNER_INVITE_TTL_HOURS ?? 48;
      if (category.type === 'doubles' && req.input.registrantId) {
        fail(422, 'VALIDATION_ERROR', 'Registering another player is for singles only');
      }
      const resolvedEntryTeam = guest
        ? { team: guest.teamName || entrant.profile?.team || 'None', teamKey: guest.teamKey ?? normalizeTeamKey(guest.teamName || entrant.profile?.team || '') }
        : await resolveTeam(models, req.input.teamName ?? registrant.profile?.team ?? '');
      const entryFields = {
        tournamentId: tournament._id, categoryId: category._id,
        playerIds: guest ? [] : players.map(player => player._id),
        registeredBy: req.user._id, submittedBy: req.user._id,
        registrantId: guest ? null : registrant._id,
        amount: category.entryFee, currency: 'PHP', paymentStatus: 'unpaid',
        teamName: resolvedEntryTeam.team || 'None',
        teamKey: resolvedEntryTeam.teamKey,
        status: inviteeNeedsInvite ? 'pending_invitee' : (category.type === 'doubles' && partnerNeedsInvite ? 'pending_partner' : 'submitted'),
        submittedAt: now,
      };
      if (guest) entryFields.guests = [guest];
      if (inviteeNeedsInvite) {
        entryFields.inviteStatus = 'pending';
        entryFields.inviteInvitedAt = now;
        entryFields.inviteExpiresAt = new Date(now.getTime() + ttlHours * 3600000);
        entryFields.inviteNonce = newInviteNonce();
      }
      if (category.type === 'doubles') {
        entryFields.partnerId = partner._id;
        entryFields.partnerStatus = partnerNeedsInvite ? 'pending' : 'accepted';
        if (partnerNeedsInvite) {
          entryFields.partnerInvitedAt = now;
          entryFields.partnerExpiresAt = new Date(now.getTime() + ttlHours * 3600000);
          entryFields.partnerInviteNonce = newInviteNonce();
        }
      }

      const saved = await connection.transaction(async session => {
        const currentTournament = await models.tournaments.findOneAndUpdate(
          { _id: tournament._id, status: 'open' },
          { $inc: { registrationRevision: 1 } }, { new: true, session },
        );
        if (!currentTournament) fail(409, 'REGISTRATION_CLOSED', 'Registration has closed');
        assertNoBlock(registrationWindow(currentTournament), 'REGISTRATION_CLOSED');
        const currentCategory = await models.tournament_categories.findById(category._id).session(session);
        if (!currentCategory || currentCategory.status === 'cancelled') {
          fail(409, 'REGISTRATION_CLOSED', 'This category is no longer accepting entries');
        }
        if (await slotCount(models, category._id, session) >= currentCategory.slotLimit) {
          fail(409, 'CATEGORY_FULL', 'This category is already full');
        }
        const [created] = await models.tournament_registrations.create([entryFields], { session });
        if (category.type === 'singles' && !inviteeNeedsInvite) {
          return models.tournament_registrations.findOneAndUpdate(
            { _id: created._id },
            { $set: { status: 'under_review' } },
            { new: true, session },
          );
        }
        return created;
      });

      if (inviteeNeedsInvite) {
        await sendInviteEmail(models, config, saved, {
          kind: 'registrant', invitee: registrant, submitter: entrant, tournament, category,
        });
      }
      if (partnerNeedsInvite && partner) {
        await sendInviteEmail(models, config, saved, {
          kind: 'partner', invitee: partner, submitter: entrant, tournament, category,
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
      const involved = [req.user._id];
      await expirePartnerInvites(models, config, { $or: [{ submittedBy: { $in: involved } }, { partnerId: { $in: involved } }, { registrantId: { $in: involved } }] });
      await runDuePaymentJobs({ models, config });
      await sendInviteReminders(models, config);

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
      await expirePartnerInvites(models, config, { _id: req.params.id, $or: [{ partnerId: req.user._id }, { registrantId: req.user._id }] });
      const entry = await models.tournament_registrations.findOne({
        _id: id.parse(req.params.id), partnerId: req.user._id,
      });
      if (!entry) fail(404, 'NOT_FOUND', 'Partner invite not found');
      if (entry.status !== 'pending_partner') fail(409, 'INVITE_DECIDED', 'This invite was already answered or expired');
      if (req.input.token && !verifyInviteToken(config, {
        entryId: String(entry._id), userId: String(req.user._id), action: req.input.action,
        nonce: entry.partnerInviteNonce, expiresAt: entry.partnerExpiresAt, token: req.input.token,
      })) {
        fail(403, 'FORBIDDEN', 'This invite link is invalid, expired, or already used. Answer from My entries instead.');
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
          partnerInviteNonce: null,
          ...(accepting ? {} : { cancelledAt: now, cancelReason: 'Partner declined the invite' }),
        } },
        { new: true },
      );
      if (!updated) fail(409, 'CONFLICT', 'The invite changed; reload and try again');
      await notifyInviteSides(models, config, updated, accepting ? 'accepted' : 'declined');
      recordActivity(models, {
        actorId: req.user._id, targetId: updated._id,
        targetType: 'registration', action: accepting ? 'partner_accepted' : 'partner_declined',
      });
      const [view] = await presentEntries(models, [updated], req.user._id);
      res.json({ data: view });
    },

    respondInvite: async (req, res) => {
      await expirePartnerInvites(models, config, { _id: req.params.id, $or: [{ partnerId: req.user._id }, { registrantId: req.user._id }] });
      const entry = await models.tournament_registrations.findOne({
        _id: id.parse(req.params.id), registrantId: req.user._id,
      });
      if (!entry) fail(404, 'NOT_FOUND', 'Entry invite not found');
      if (entry.status !== 'pending_invitee') fail(409, 'INVITE_DECIDED', 'This invite was already answered or expired');
      if (req.input.token && !verifyInviteToken(config, {
        entryId: String(entry._id), userId: String(req.user._id), action: req.input.action,
        nonce: entry.inviteNonce, expiresAt: entry.inviteExpiresAt, token: req.input.token,
      })) {
        fail(403, 'FORBIDDEN', 'This invite link is invalid, expired, or already used. Answer from My entries instead.');
      }

      const now = new Date();
      if (entry.inviteExpiresAt && entry.inviteExpiresAt <= now) {
        await models.tournament_registrations.updateOne(
          { _id: entry._id, status: 'pending_invitee' },
          { $set: {
            status: 'cancelled', inviteStatus: 'expired', cancelledAt: now,
            cancelReason: 'Invite expired',
          } },
        );
        fail(409, 'INVITE_EXPIRED', 'This invite has expired');
      }

      const accepting = req.input.action === 'accept';
      const updated = await models.tournament_registrations.findOneAndUpdate(
        { _id: entry._id, status: 'pending_invitee' },
        { $set: {
          status: accepting ? 'under_review' : 'cancelled',
          inviteStatus: accepting ? 'accepted' : 'declined',
          inviteRespondedAt: now,
          inviteNonce: null,
          ...(accepting ? {} : { cancelledAt: now, cancelReason: 'Registrant declined the invite' }),
        } },
        { new: true },
      );
      if (!updated) fail(409, 'CONFLICT', 'The invite changed; reload and try again');
      await notifyInviteSides(models, config, updated, accepting ? 'accepted' : 'declined');
      recordActivity(models, {
        actorId: req.user._id, targetId: updated._id,
        targetType: 'registration', action: accepting ? 'invite_accepted' : 'invite_declined',
      });
      const [view] = await presentEntries(models, [updated], req.user._id);
      res.json({ data: view });
    },

    cancelEntry: async (req, res) => {
      const entry = await models.tournament_registrations.findOne({
        _id: id.parse(req.params.id),
        $or: [{ submittedBy: req.user._id }, { partnerId: req.user._id }],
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
          ...(entry.status === 'pending_invitee' ? { inviteStatus: 'cancelled' } : {}),
        } },
        { new: true },
      );
      if (!updated) fail(409, 'CONFLICT', 'The entry changed; reload and try again');

      if (entry.status === 'pending_partner' || entry.status === 'pending_invitee') {
        await notifyInviteSides(models, config, updated, 'cancelled', reasonText);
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
      const { q, categoryId } = partnerSearchQuery.parse(req.query);
      const trimmed = q.trim();
      // IDs are issued in uppercase only (TP_ALPHABET), so "tp-abcd2345" is the same player.
      const exactTpId = /^TP-[A-Z2-9]{8}$/i.test(trimmed) ? trimmed.toUpperCase() : null;
      const exactEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed) ? trimmed.toLowerCase() : null;
      if (!exactTpId && !exactEmail && trimmed.length < 3) {
        fail(422, 'VALIDATION_ERROR', 'Type at least 3 characters to search by name');
      }
      const base = { _id: { $ne: req.user._id }, status: 'active', roles: 'player', 'profile.verificationStatus': 'verified' };
      let category = null;
      let taken = new Set();
      let sex = null;
      if (categoryId) {
        category = await models.tournament_categories.findById(categoryId).select('type gender ageGroup').lean();
        if (!category) fail(404, 'NOT_FOUND', 'Category not found');
        // Pending invites count too: a partner someone else already picked is taken for this category.
        const takenIds = await models.tournament_registrations.distinct('playerIds', { categoryId: category._id, status: { $in: LIVE_ENTRY_STATUSES } });
        taken = new Set(takenIds.map(String));
        const ownSex = req.user.profile?.sex;
        sex = category.gender === 'mens' ? 'male'
          : category.gender === 'womens' ? 'female'
            : category.type === 'doubles' && ownSex ? (ownSex === 'male' ? 'female' : 'male') : null;
      }
      // Same checks createEntry runs. A matching player who fails one is reported with the reason
      // instead of vanishing, so the searcher knows why someone they expected is missing.
      const unavailableReason = (player, name) => {
        if (taken.has(String(player._id))) return `${name} is already entered or invited in this category`;
        if (sex && player.profile?.sex !== sex) return `${name} is not eligible: this category needs a ${sex} player`;
        const profileBlock = requiredProfileBlock([player]);
        if (profileBlock) return profileBlock;
        if (category && ageEligibility(category.ageGroup, player.profile?.birthdate)) return `${name} is not in the ${category.ageGroup} age group`;
        return null;
      };
      let players;
      if (exactTpId) {
        players = await models.users.find({ ...base, 'profile.tournamentPlayerId': exactTpId }).select('profile email').limit(5).lean();
      } else if (exactEmail) {
        players = await models.users.find({ ...base, email: exactEmail }).select('profile email').limit(5).lean();
      } else {
        const terms = trimmed.split(/\s+/).map(term => ({ $regex: term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' }));
        // Fetch more than the 20 shown, since some matches move to `unavailable` below.
        players = await models.users.find({
          ...base,
          $and: terms.map(regex => ({ $or: [{ 'profile.firstName': regex }, { 'profile.lastName': regex }, { 'profile.middleName': regex }, { 'profile.suffix': regex }] })),
        }).select('profile email').sort({ 'profile.lastName': 1, 'profile.firstName': 1 }).limit(50).lean();
      }
      const data = [];
      const unavailable = [];
      for (const player of players) {
        const profile = player.profile ?? {};
        const middle = profile.middleName ? ` ${profile.middleName}` : '';
        const suffix = profile.suffix ? ` ${profile.suffix}` : '';
        const name = `${profile.firstName ?? ''}${middle} ${profile.lastName ?? ''}${suffix}`.trim().replace(/\s+/g, ' ');
        const reason = unavailableReason(player, name);
        if (reason) {
          if (unavailable.length < 10) unavailable.push({ id: String(player._id), name, reason });
        } else if (data.length < 20) {
          data.push({
            id: String(player._id),
            name,
            age: ageOn(profile.birthdate),
            city: profile.address?.cityName ?? '',
            team: profile.team ?? '',
            verificationStatus: profile.verificationStatus ?? 'none',
            tournamentPlayerId: profile.tournamentPlayerId ?? '',
          });
        }
      }
      const nameCounts = new Map();
      for (const player of data) nameCounts.set(player.name.toLowerCase(), (nameCounts.get(player.name.toLowerCase()) ?? 0) + 1);
      const notices = [...nameCounts.entries()]
        .filter(([, count]) => count > 1)
        .map(([name, count]) => `${count} players share the name "${name}". Check age, city and team.`);
      res.json({ data, meta: { notices, unavailable } });
    },

    guestCheck: async (req, res) => {
      const tournament = await get(models.tournaments, req.params.id);
      assertNoBlock(registrationWindow(tournament), 'REGISTRATION_CLOSED');
      const birthdate = req.input.birthdate instanceof Date ? req.input.birthdate : new Date(req.input.birthdate);
      const key = identityKey({ firstName: req.input.firstName, lastName: req.input.lastName, birthdate });
      if (!key) fail(422, 'VALIDATION_ERROR', 'Enter the name and birthdate');
      const clash = await models.users.findOne({
        $or: [
          { 'profile.verificationStatus': 'verified', 'profile.identityKey': key },
          { 'profile.verificationStatus': 'pending', 'profile.identityKey': key },
        ],
      }).select('_id').lean();
      if (clash) {
        fail(409, 'GUEST_MATCHES_ACCOUNT',
          'A player with this name and birthdate already has an account. Ask them to enter or accept the invite instead of registering as a guest.');
      }
      const sameTournamentGuest = await models.tournament_registrations.findOne({
        tournamentId: tournament._id,
        guests: { $elemMatch: { firstName: req.input.firstName.trim(), lastName: req.input.lastName.trim() } },
      }).select('guests').lean();
      if (sameTournamentGuest?.guests?.some(candidate =>
        identityKey({ firstName: candidate.firstName, lastName: candidate.lastName, birthdate: candidate.birthdate }) === key)) {
        fail(409, 'GUEST_ALREADY_ENTERED',
          'This guest is already entered in this tournament. Ask them to use their account, or pick another player.');
      }
      res.json({ data: { match: false } });
    },

    listGuestDocuments: async (req, res) => {
      const entry = await models.tournament_registrations.findById(id.parse(req.params.id)).lean();
      if (!entry) fail(404, 'NOT_FOUND', 'Entry not found');
      if (!sameId(entry.submittedBy, req.user._id)) await assertGuestDocumentScope(models, req.user, entry);
      const documents = await listGuestDocs(models, entry._id);
      res.json({ data: documents.map(guestDocumentSummary) });
    },

    uploadGuestDocument: async (req, res) => {
      const entry = await models.tournament_registrations.findById(id.parse(req.params.id));
      if (!entry) fail(404, 'NOT_FOUND', 'Entry not found');
      if (!sameId(entry.submittedBy, req.user._id)) fail(403, 'FORBIDDEN', 'Only the submitter can upload guest documents');
      const guestIndex = Number(req.params.index);
      if (!entry.guests?.[guestIndex]) fail(404, 'NOT_FOUND', 'Guest not found on this entry');
      if (['approved', 'active'].includes(entry.status)) fail(409, 'CONFLICT', 'Guest details are frozen once the entry is approved');
      if (!req.file) fail(422, 'VALIDATION_ERROR', 'Choose a file to upload');
      const kind = z.enum(['valid_id', 'guardian_id', 'birth_certificate']).parse(req.params.kind);
      const document = await storeGuestDocument({ models, connection, entry, guestIndex, kind, file: req.file });
      recordActivity(models, {
        actorId: req.user._id, targetId: entry._id, targetType: 'registration', action: 'guest_document_uploaded',
        reason: `guest ${guestIndex} ${kind}`,
      });
      res.status(201).json({ data: guestDocumentSummary(document.toObject ? document.toObject() : document) });
    },
  };
}
