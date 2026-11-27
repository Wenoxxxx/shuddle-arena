import { deletedUserIds, withoutDeletedEntries } from '../services/deleted-users.js';
import { playerName } from '../../../shared/player-name.mjs';
import { SCHEDULED_TOURNAMENT_STATUSES } from '../../../shared/tournament-status.mjs';
import { bestOfThree, scoringLockReason, stageRules } from '../services/category-formats.js';
import { randomInt } from 'node:crypto';
import { z } from 'zod';
import { fail, isAdmin, list, sameId } from '../utils/http.js';
import { id, text } from '../validators/common.js';
import { tournamentAccess } from '../middleware/authorization.js';
import { rotateSession } from '../services/auth.js';
import { recordActivity } from '../services/activity.js';
import { assertCategoryForSport, defaultStageFormats, organizerSportOf, sportOf } from '../services/sports.js';
import { ageOn, isUnder18 } from '../services/age.js';
import { publicStatuses, sports, transitions, publishRequiredFields } from '../validators/tournaments.js';
import {
  slotHoldingFilter, LIVE_ENTRY_STATUSES, DOCUMENT_REJECTION_REASONS, GUEST_DOCUMENT_REJECTION_REASONS, REJECTION_REASONS,
  registrationWindow, expirePartnerInvites, notifyPlayer, notificationRecipients, contactEmail, generateEntryCode, slotCount, entryDisplayParts,
} from '../services/entries.js';
import { buildDecisionEmail, deliverTournamentEmail } from '../services/tournament-mail.js';
import {
  openDocumentStream, signedManagerDocumentToken, verifyManagerDocumentToken,
} from '../services/documents.js';
import { runDuePaymentJobs } from '../services/tournament-payments.js';
import { resolveTeam } from '../services/teams.js';
import { storeTournamentImage, removeTournamentImage, openTournamentMediaStream } from '../services/tournament-media.js';
import { releaseTournamentCourtBlocks } from '../services/scheduling.js';
import { notifyUsers } from '../services/notifications.js';
import { organizerCanCancel, createWithdrawalsService } from '../services/withdrawals.js';

/** Every detail the create form collects must be set before a draft can go live. */
export const publishRequiredPaymentFields = ['gcashQrUrl', 'bankDetails', 'paymentDeadline', 'refundPolicyText'];
const publishRequiredContactFields = ['name', 'phone', 'email'];

/** Missing publish-required fields on the (possibly merged) object. */
export function missingPublishFields(tournament) {
  const missing = publishRequiredFields.filter(field => !tournament[field]);
  const contact = tournament.contactPerson ?? {};
  for (const field of publishRequiredContactFields) {
    if (!contact[field]) missing.push(`contactPerson.${field}`);
  }
  const payment = tournament.payment ?? {};
  for (const field of publishRequiredPaymentFields) {
    if (payment[field] == null || payment[field] === '') missing.push(`payment.${field}`);
  }
  return missing;
}

/** Throw 422 if any publish-required field is missing on the (possibly merged) object. */
function assertPublishReady(tournament) {
  const missing = missingPublishFields(tournament);
  if (missing.length) {
    fail(422, 'VALIDATION_ERROR', `Fields required before publishing: ${missing.join(', ')}`);
  }
}

/** Organizer access requires the same verified identity as tournament entry. */
function assertVerifiedPlayer(user, action = 'requesting organizer access') {
  const status = user?.profile?.verificationStatus ?? 'none';
  if (status === 'verified') return;
  const message = status === 'pending'
    ? `Your Tournament Player verification is pending review. ${action[0].toUpperCase()}${action.slice(1)} is blocked until it is decided.`
    : status === 'rejected'
      ? `Your Tournament Player verification was rejected. Resubmit it before ${action}.`
      : `Complete Tournament Player verification before ${action}.`;
  fail(403, 'VERIFICATION_REQUIRED', message);
}

/** Tournament detail visibility: managers and admins see drafts, everyone else public statuses. */
async function viewableTournament(models, user, tournamentId) {
  let tournament = null;
  if (user && (isAdmin(user) || user.roles.includes('tournament_organizer'))) {
    const hasAccess = isAdmin(user) ||
      await models.tournament_organizers.exists({
        tournamentId, userId: user._id, status: { $ne: 'revoked' },
      });
    if (hasAccess) tournament = await models.tournaments.findById(tournamentId).lean();
  }
  if (!tournament) {
    tournament = await models.tournaments.findOne({
      _id: tournamentId, status: { $in: publicStatuses },
    }).lean();
  }
  if (!tournament) fail(404, 'NOT_FOUND', 'Tournament not found');
  return tournament;
}

/** Minimal player identity for organizer-facing registration lists. */
function playerSummary(user) {
  if (!user) return null;
  const name = playerName(user.profile);
  return {
    id: String(user._id), name: name || user.email || 'Player', email: user.email ?? '',
    idStatus: user.profile?.idStatus ?? 'unverified',
  };
}

const registrationSelect = [
  'tournamentId', 'categoryId', 'playerIds', 'registeredBy', 'submittedBy', 'partnerId',
  'partnerStatus', 'teamName', 'seed', 'status', 'paymentStatus', 'amount', 'currency',
  'submittedAt', 'createdAt', 'entryCode', 'paymentDeadline', 'decision', 'decidedBy',
  'decidedAt', 'approvedAt', 'rejectedAt', 'rejectionReason', 'rejectionNote',
].join(' ');

/** Tournament fields the organizer may still change after publishing. */
const LIVE_TOURNAMENT_FIELDS = ['officialPlayersFrom'];

// Category edits after publishing: statuses that still allow them, and the fields with extra rules.
const CATEGORY_EDITABLE_STATUSES = ['draft', 'open', 'closed', 'postponed'];
const CATEGORY_ELIGIBILITY_FIELDS = ['type', 'gender', 'ageGroup', 'requiresBirthCert'];
const CATEGORY_DRAW_FIELDS = ['format', 'qualifyPerGroup', 'citySeparation'];

const DOCUMENT_LABELS = {
  valid_id: 'Valid ID',
  guardian_id: 'Guardian ID',
  birth_certificate: 'Birth certificate',
};

const CATEGORY_REVIEW_FIELDS = [
  '_id', 'type', 'gender', 'ageGroup', 'levelLabel', 'entryFee', 'slotLimit',
  'requiresBirthCert',
].join(' ');

function addressText(address) {
  if (!address) return '';
  return [address.barangayName, address.cityName, address.provinceName, address.regionName]
    .filter(Boolean).join(', ');
}

function playerReviewSummary(user) {
  if (!user) return null;
  const profile = user.profile ?? {};
  return {
    id: String(user._id),
    name: playerName(profile) || user.email || 'Player',
    firstName: profile.firstName ?? '',
    lastName: profile.lastName ?? '',
    email: user.email ?? '',
    phone: profile.phone ?? '',
    birthdate: profile.birthdate ?? null,
    age: ageOn(profile.birthdate),
    under18: isUnder18(profile.birthdate),
    sex: profile.sex ?? '',
    address: addressText(profile.address),
    team: profile.team ?? '',
    idStatus: profile.idStatus ?? 'unverified',
    duplicateFlag: Boolean(profile.duplicateFlag),
    verificationStatus: profile.verificationStatus ?? 'none',
    tournamentPlayerId: profile.tournamentPlayerId ?? '',
  };
}

function requiredDocumentKinds(category, user) {
  const kinds = ['valid_id'];
  if (isUnder18(user?.profile?.birthdate)) kinds.push('guardian_id');
  if (category?.requiresBirthCert || category?.ageGroup) kinds.push('birth_certificate');
  return kinds;
}

function documentSummary(document) {
  return {
    id: String(document._id),
    kind: document.kind,
    label: DOCUMENT_LABELS[document.kind] ?? document.kind,
    contentType: document.contentType,
    size: document.size,
    originalName: document.originalName ?? '',
    uploadedAt: document.uploadedAt,
  };
}

/** Resolve tournament/category/player references for a batch of registrations. */
async function presentRegistrations(models, registrations) {
  const items = registrations.map(entry => entry.toObject ? entry.toObject() : entry);
  const tournamentIds = [...new Set(items.map(entry => entry.tournamentId).filter(Boolean))];
  const categoryIds = [...new Set(items.map(entry => entry.categoryId).filter(Boolean))];
  const userIds = [...new Set(items
    .flatMap(entry => [...(entry.playerIds ?? []), entry.partnerId, entry.submittedBy, entry.decidedBy])
    .filter(Boolean)
    .map(String))];

  const [tournaments, categories, users] = await Promise.all([
    models.tournaments.find({ _id: { $in: tournamentIds } }).select('name status').lean(),
    models.tournament_categories.find({ _id: { $in: categoryIds } }).select('type gender ageGroup levelLabel entryFee').lean(),
    models.users.find({ _id: { $in: userIds } }).select('email profile').lean(),
  ]);
  const tournamentById = new Map(tournaments.map(tournament => [String(tournament._id), tournament]));
  const categoryById = new Map(categories.map(category => [String(category._id), category]));
  const userById = new Map(users.map(user => [String(user._id), user]));

  return items.map(entry => ({
    ...entry,
    tournament: tournamentById.get(String(entry.tournamentId)) ?? null,
    category: categoryById.get(String(entry.categoryId)) ?? null,
    players: (entry.playerIds ?? []).map(playerId => playerSummary(userById.get(String(playerId)))).filter(Boolean),
    partner: entry.partnerId ? playerSummary(userById.get(String(entry.partnerId))) : null,
    submitter: entry.submittedBy ? playerSummary(userById.get(String(entry.submittedBy))) : null,
    decider: entry.decidedBy ? playerSummary(userById.get(String(entry.decidedBy))) : null,
  }));
}

/** Full review screen payload: profile details, document metadata, and screening flags. */
async function presentRegistrationDetail(models, entry, tournament, category, users, decider) {
  const playerIds = entry.playerIds ?? [];
  const byId = new Map(users.map(user => [String(user._id), user]));
  const [documents, liveEntries, guestDocs] = await Promise.all([
    models.player_documents.find({ userId: { $in: playerIds } })
      .select('userId kind contentType size originalName uploadedAt')
      .sort({ kind: 1 }).lean(),
    models.tournament_registrations.find({
      tournamentId: entry.tournamentId,
      playerIds: { $in: playerIds },
      status: { $in: LIVE_ENTRY_STATUSES },
      _id: { $ne: entry._id },
    }).select('playerIds categoryId status').lean(),
    models.guest_documents.find({ entryId: entry._id })
      .select('guestIndex kind contentType size originalName uploadedAt')
      .sort({ guestIndex: 1, kind: 1 }).lean(),
  ]);

  const documentsByPlayer = new Map();
  for (const document of documents) {
    const key = String(document.userId);
    if (!documentsByPlayer.has(key)) documentsByPlayer.set(key, []);
    documentsByPlayer.get(key).push(document);
  }

  const players = playerIds.map((playerId) => {
    const user = byId.get(String(playerId));
    const summary = playerReviewSummary(user);
    if (!summary) return null;
    const required = requiredDocumentKinds(category, user);
    const existing = documentsByPlayer.get(String(playerId)) ?? [];
    const missing = required.filter(kind => !existing.some(document => document.kind === kind));
    return {
      ...summary,
      documents: existing.map(documentSummary),
      requiredDocuments: required.map(kind => ({ kind, label: DOCUMENT_LABELS[kind] ?? kind })),
      missingDocuments: missing.map(kind => ({ kind, label: DOCUMENT_LABELS[kind] ?? kind })),
    };
  }).filter(Boolean);

  const limit = tournament?.perPlayerCategoryLimit ?? null;
  const categoryLimit = [];
  if (limit) {
    for (const player of players) {
      const count = liveEntries.filter(candidate =>
        (candidate.playerIds ?? []).some(value => String(value) === player.id)).length;
      if (count > limit) {
        categoryLimit.push(`${player.name} has ${count} live entries in this tournament (limit ${limit}).`);
      }
    }
  }

  const pairKey = playerIds.length ? playerIds.map(String).sort().join(':') : null;
  const samePair = pairKey ? liveEntries.find(candidate =>
    (candidate.playerIds ?? []).map(String).sort().join(':') === pairKey) : null;
  const overlapping = samePair ?? (playerIds.length ? liveEntries.find(candidate =>
    (candidate.playerIds ?? []).some(value => playerIds.some(playerId => String(playerId) === String(value)))) : null);
  const duplicateEntry = overlapping
    ? `${samePair ? 'This pair' : 'A player in this entry'} already has a live entry in this category.`
    : '';

  const duplicateAccounts = players
    .filter(player => player.duplicateFlag)
    .map(player => `${player.name} matches another account with the same name and birthdate.`);

  const missingDocuments = players
    .filter(player => player.missingDocuments.length > 0)
    .map(player => `${player.name}: ${player.missingDocuments.map(document => document.label).join(', ')}`);

  const guests = (entry.guests ?? []).map((guest, index) => {
    const existing = guestDocs.filter(document => document.guestIndex === index);
    const required = ['valid_id'];
    if (category?.requiresBirthCert || category?.ageGroup) required.push('birth_certificate');
    if (isUnder18(guest.birthdate) && !['parent', 'guardian', 'coach'].includes(guest.relationship)) required.push('guardian_id');
    const missing = required.filter(kind => !existing.some(document => document.kind === kind));
    const middle = guest.middleName ? ` ${guest.middleName}` : '';
    const suffix = guest.suffix ? ` ${guest.suffix}` : '';
    return {
      index,
      guest: true,
      name: `${guest.firstName ?? ''}${middle} ${guest.lastName ?? ''}${suffix}`.trim().replace(/\s+/g, ' '),
      firstName: guest.firstName ?? '', lastName: guest.lastName ?? '', middleName: guest.middleName ?? '',
      suffix: guest.suffix ?? '', birthdate: guest.birthdate ?? null, age: ageOn(guest.birthdate),
      under18: isUnder18(guest.birthdate), sex: guest.sex ?? '',
      city: guest.cityName ?? '', team: guest.teamName || entry.teamName || 'None',
      relationship: guest.relationship ?? null,
      documents: existing.map(documentSummary),
      requiredDocuments: required.map(kind => ({ kind, label: DOCUMENT_LABELS[kind] ?? kind })),
      missingDocuments: missing.map(kind => ({ kind, label: DOCUMENT_LABELS[kind] ?? kind })),
    };
  });
  for (const guest of guests.filter(item => item.missingDocuments.length > 0)) {
    missingDocuments.push(`${guest.name} (guest): ${guest.missingDocuments.map(document => document.label).join(', ')}`);
  }

  const submitterRecord = entry.submittedBy ? byId.get(String(entry.submittedBy)) : null;

  return {
    ...entry,
    tournament: tournament ? {
      _id: tournament._id, name: tournament.name, status: tournament.status,
      startsAt: tournament.startsAt, endsAt: tournament.endsAt,
      perPlayerCategoryLimit: tournament.perPlayerCategoryLimit,
      jerseyOption: tournament.jerseyOption,
      payment: tournament.payment ?? null,
      contactPerson: tournament.contactPerson ?? null,
    } : null,
    category,
    players,
    guests,
    partner: entry.partnerId ? playerReviewSummary(byId.get(String(entry.partnerId))) : null,
    submitter: entry.submittedBy ? playerReviewSummary(byId.get(String(entry.submittedBy))) : null,
    registeredBy: submitterRecord ? playerReviewSummary(submitterRecord) : null,
    decision: entry.decision ? {
      status: entry.decision,
      by: playerReviewSummary(decider),
      at: entry.decidedAt,
      reasonCode: entry.rejectionReason ?? '',
      reasonLabel: REJECTION_REASONS[entry.rejectionReason] ?? '',
      note: entry.rejectionNote ?? '',
      entryCode: entry.entryCode ?? '',
      paymentDeadline: entry.paymentDeadline ?? null,
    } : null,
    cancellation: entry.status === 'cancelled' ? {
      reason: entry.cancelReason ?? '',
      at: entry.cancelledAt ?? null,
      byOrganizer: Boolean(entry.withdrawal?.byOrganizer),
      refundStatus: entry.refundStatus ?? null,
    } : null,
    canOrganizerCancel: organizerCanCancel(entry, tournament),
    flags: {
      categoryLimit,
      duplicateEntry,
      duplicateAccounts,
      missingDocuments,
      partnerConfirmed: category?.type === 'doubles' ? entry.partnerStatus === 'accepted' : true,
      paymentDeadlineSet: Boolean(tournament?.payment?.paymentDeadline),
    },
  };
}

/** Request handlers for tournaments; dependencies are injected for testing. */
export function createTournamentsController(models, connection, config) {
  async function categoriesWithSlots(tournamentId) {
    const categories = await models.tournament_categories.find({ tournamentId }).lean();
    if (!categories.length) return [];
    const counts = await models.tournament_registrations.aggregate([
      { $match: { categoryId: { $in: categories.map(category => category._id) }, ...slotHoldingFilter() } },
      { $group: { _id: '$categoryId', count: { $sum: 1 } } },
    ]);
    const countByCategory = new Map(counts.map(row => [String(row._id), row.count]));
    return categories.map(category => {
      const entryCount = countByCategory.get(String(category._id)) ?? 0;
      return { ...category, entryCount, slotsRemaining: Math.max(0, category.slotLimit - entryCount) };
    });
  }

  const hasAvailableCategory = categories => categories.some(category => category.status !== 'cancelled' && category.slotsRemaining > 0);
  return {

    // ── Public / player ───────────────────────────────────────────────────────

    getTournaments: async (req, res) => {
      const { status, venue, type, sport, page, limit } = z.object({
        status: z.enum([...publicStatuses]).optional(),
        venue:  z.string().trim().max(200).optional(),
        type:   z.enum(['singles', 'doubles']).optional(),
        sport:  z.enum(sports).optional(),
        page:   z.coerce.number().int().min(1).max(100000).default(1),
        limit:  z.coerce.number().int().min(1).max(100).default(20),
      }).parse(req.query);

      const filter = { status: { $in: status ? [status] : publicStatuses }, archivedAt: null };
      if (status === 'ongoing' || SCHEDULED_TOURNAMENT_STATUSES.includes(status)) {
        const now = new Date();
        const inEventWindow = { startsAt: { $lte: now }, $or: [{ endsAt: null }, { endsAt: { $gt: now } }] };
        if (status === 'ongoing') {
          delete filter.status;
          filter.$or = [{ status }, { status: { $in: SCHEDULED_TOURNAMENT_STATUSES }, ...inEventWindow }];
        } else {
          filter.$nor = [inEventWindow];
        }
      }
      if (venue) filter.venue = { $regex: venue.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
      // Tournaments created before the sport field are badminton.
      if (sport) filter.sport = sport === 'badminton' ? { $in: ['badminton', null] } : sport;

      if (type) {
        const ids = await models.tournament_categories.find({ type }).distinct('tournamentId');
        filter._id = { $in: ids };
      }

      const [data, total] = await Promise.all([
        models.tournaments.find(filter).sort({ startsAt: 1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean(),
        models.tournaments.countDocuments(filter),
      ]);
      res.json({ data, meta: { page, limit, total } });
    },

    getTournamentsMine: async (req, res) => {
      const ids = await models.tournament_organizers
        .find({ userId: req.user._id, status: { $ne: 'revoked' } })
        .distinct('tournamentId');
      const filter = isAdmin(req.user) ? {} : { _id: { $in: ids } };
      if (String(req.query.archived) !== 'true') filter.archivedAt = null;
      await list(models.tournaments, filter, req, res);
    },

    /** The one tournament this organizer works in; switching happens only on Dashboard > Settings. */
    getCurrentTournament: async (req, res) => {
      const ids = isAdmin(req.user)
        ? await models.tournaments.distinct('_id')
        : await models.tournament_organizers
          .find({ userId: req.user._id, status: { $ne: 'revoked' } })
          .distinct('tournamentId');
      const requested = req.query.tournament ? id.parse(req.query.tournament) : null;
      if (requested && !ids.some(value => sameId(value, requested))) {
        fail(403, 'FORBIDDEN', 'You do not manage that tournament');
      }
      // Keep the selected tournament available in the header after archiving.
      const selectedId = requested ?? req.user.currentTournamentId;
      const tournaments = await models.tournaments.find({
        _id: { $in: ids },
        $or: [{ archivedAt: null }, { _id: selectedId ?? null }],
      }).select('name status startsAt endsAt updatedAt').sort({ updatedAt: -1, _id: -1 }).lean();

      let current;
      if (requested) {
        current = tournaments.find(tournament => sameId(tournament._id, requested)) ?? null;
        if (!current) fail(404, 'NOT_FOUND', 'Tournament not found');
      } else {
        current = tournaments.find(tournament => sameId(tournament._id, req.user.currentTournamentId))
          ?? tournaments[0] ?? null;
      }
      if (current && !sameId(req.user.currentTournamentId, current._id)) {
        await models.users.updateOne({ _id: req.user._id }, { $set: { currentTournamentId: current._id } });
      }
      res.json({ data: {
        tournament: current ? { ...current, id: String(current._id) } : null,
        tournaments,
      } });
    },

    patchCurrentTournament: async (req, res) => {
      const tournamentId = id.parse(req.input.tournamentId);
      const managed = isAdmin(req.user)
        ? await models.tournaments.exists({ _id: tournamentId })
        : await models.tournament_organizers.exists({
          tournamentId, userId: req.user._id, status: { $ne: 'revoked' },
        });
      if (!managed) fail(403, 'FORBIDDEN', 'You do not manage that tournament');
      const tournament = await models.tournaments.findById(tournamentId)
        .select('name status startsAt endsAt updatedAt').lean();
      if (!tournament) fail(404, 'NOT_FOUND', 'Tournament not found');
      await models.users.updateOne({ _id: req.user._id }, { $set: { currentTournamentId: tournament._id } });
      recordActivity(models, {
        actorId: req.user._id, targetId: tournament._id,
        targetType: 'tournament', action: 'current_tournament_changed', reason: tournament.name,
      });
      res.json({ data: { tournament: { ...tournament, id: String(tournament._id) } } });
    },

    /** One-time sport choice for organizers who have none saved; later changes stay with staff/admin. */
    patchOrganizerSport: async (req, res) => {
      const { sport } = req.input;
      // The filter makes the choice atomic: a second request, or an account with a sport already, matches nothing.
      const { modifiedCount } = await models.users.updateOne(
        { _id: req.user._id, roles: 'tournament_organizer', organizerSport: null },
        { $set: { organizerSport: sport } },
      );
      if (!modifiedCount) fail(409, 'CONFLICT', 'Your organizer sport is already set. Ask staff to change it');
      recordActivity(models, {
        actorId: req.user._id, targetId: req.user._id,
        targetType: 'user', action: 'organizer_sport_chosen', reason: sport,
      });
      res.json({ data: { organizerSport: sport } });
    },

    getTournamentsById: async (req, res) => {
      const tournamentId = id.parse(req.params.id);
      let tournament = null;

      // Organizers can view their own draft tournaments
      if (req.user && (isAdmin(req.user) || req.user.roles.includes('tournament_organizer'))) {
        const hasAccess = isAdmin(req.user) ||
          await models.tournament_organizers.exists({
            tournamentId, userId: req.user._id, status: { $ne: 'revoked' },
          });
        if (hasAccess) tournament = await models.tournaments.findById(tournamentId).lean();
      }

      // Fall back to public-only lookup
      if (!tournament) {
        tournament = await models.tournaments.findOne({
          _id: tournamentId, status: { $in: publicStatuses },
        }).lean();
      }

      if (!tournament) fail(404, 'NOT_FOUND', 'Tournament not found');

      const categories = await categoriesWithSlots(tournamentId);
      res.json({ data: {
        ...tournament,
        categories,
        registrationOpen: !registrationWindow(tournament) && hasAvailableCategory(categories),
      } });
    },

    // ── Organizer: tournament CRUD ────────────────────────────────────────────

    postTournaments: async (req, res) => {
      const sport = organizerSportOf(req.user);
      if (req.input.sport && req.input.sport !== sport) {
        fail(403, 'FORBIDDEN', `Your organizer account is for ${sport} tournaments`);
      }
      if (req.input.pickleballRules && sport !== 'pickleball') {
        fail(422, 'VALIDATION_ERROR', 'Pickleball rules apply to pickleball tournaments only');
      }
      const tournament = await connection.transaction(async session => {
        const [created] = await models.tournaments.create(
          [{ ...req.input, sport, organizerId: req.user._id, status: 'draft' }],
          { session },
        );
        await models.tournament_organizers.create(
          [{ tournamentId: created._id, userId: req.user._id, role: 'main', status: 'active' }],
          { session },
        );
        return created;
      });
      res.status(201).json({ data: tournament });
      recordActivity(models, {
        actorId: req.user._id, targetId: tournament._id,
        targetType: 'tournament', action: 'tournament_created', reason: tournament.name,
      });
    },

    patchTournamentsById: async (req, res) => {
      const tournament = await tournamentAccess(models, req.user, req.params.id);
      const { status: nextStatus, ...fields } = req.input;
      if (fields.pickleballRules && sportOf(tournament) !== 'pickleball') {
        fail(422, 'VALIDATION_ERROR', 'Pickleball rules apply to pickleball tournaments only');
      }

      if (['cancelled', 'postponed'].includes(nextStatus)) {
        // These need new dates, refunds and confirmation: use POST /tournaments/:id/postpone or /cancel.
        fail(409, 'USE_DEDICATED_ACTION', nextStatus === 'cancelled'
          ? 'Use the Cancel tournament action, which queues refunds and asks for confirmation'
          : 'Use the Postpone tournament action, which sets the new dates');
      }

      // Status transition validation
      if (nextStatus) {
        const startingAfterRegistration = tournament.status === 'open' && nextStatus === 'ongoing'
          && ((tournament.registrationClosesAt && new Date() > tournament.registrationClosesAt)
            || !hasAvailableCategory(await categoriesWithSlots(tournament._id)));
        if (!startingAfterRegistration && !transitions[tournament.status].includes(nextStatus)) {
          fail(409, 'CONFLICT', `Cannot transition from '${tournament.status}' to '${nextStatus}'`);
        }
        if (nextStatus === 'open') {
          // Merge pending edits into current state for publish check
          const merged = { ...tournament.toObject(), ...fields };
          for (const key of ['payment', 'contactPerson']) {
            if (fields[key]) merged[key] = { ...(tournament[key] ?? {}), ...fields[key] };
          }
          assertPublishReady(merged);
          // Categories can only be added to drafts, so an empty published pickleball tournament could never take entries.
          // Pickleball only: badminton publishing keeps its existing behaviour.
          if (sportOf(tournament) === 'pickleball' && !await models.tournament_categories.exists({ tournamentId: tournament._id })) {
            fail(422, 'VALIDATION_ERROR', 'Add at least one category before publishing');
          }
        }
      }

      // Field edits only allowed on draft tournaments; the official players time stays editable after publishing
      const liveFields = LIVE_TOURNAMENT_FIELDS;
      const draftOnlyEdits = Object.keys(fields).filter(key => !liveFields.includes(key));
      if (draftOnlyEdits.length > 0 && tournament.status !== 'draft') {
        fail(409, 'CONFLICT', 'Only draft tournaments can have their details edited');
      }

      const editable = tournament.status === 'draft'
        ? fields
        : Object.fromEntries(Object.entries(fields).filter(([key]) => liveFields.includes(key)));
      const $set = { ...editable, ...(nextStatus ? { status: nextStatus } : {}) };
      let updated;
      let releasedBlocks = 0;
      if (['cancelled', 'postponed'].includes(nextStatus)) {
        await connection.transaction(async session => {
          updated = await models.tournaments.findOneAndUpdate(
            { _id: tournament._id, status: tournament.status },
            { $set }, { new: true, runValidators: true, session },
          );
          if (!updated) fail(409, 'CONFLICT', 'Tournament changed; reload and retry');
          releasedBlocks = await releaseTournamentCourtBlocks(models, updated._id, session);
          const entries = await models.tournament_registrations.find({ tournamentId: updated._id }).select('playerIds submittedBy').session(session).lean();
          const userIds = await notificationRecipients(
            models,
            entries.flatMap(entry => [...(entry.playerIds ?? []), entry.submittedBy]).filter(Boolean),
            session,
          );
          if (userIds.length) await models.notifications.create(userIds.map(userId => ({
            userId, type: 'schedule_change', channel: 'in_app',
            title: nextStatus === 'cancelled' ? 'Tournament cancelled' : 'Tournament postponed',
            message: `${updated.name} was ${nextStatus}.`,
            related: { tournamentId: updated._id },
            actionUrl: `/player/tournaments/${updated._id}`,
          })), { session, ordered: true });
        });
      } else {
        updated = await models.tournaments.findOneAndUpdate(
          { _id: tournament._id, status: tournament.status },
          { $set },
          { new: true, runValidators: true },
        );
      }
      if (!updated) fail(409, 'CONFLICT', 'Tournament changed; reload and retry');
      if (tournament.status === 'draft' && nextStatus === 'open') await notifyUsers(models, { roles: 'player' }, {
        type: 'tournament', title: 'New tournament', message: `${updated.name} is now open for registration.`,
        related: { tournamentId: updated._id }, actionUrl: `/player/tournaments/${updated._id}`,
      });
      if (releasedBlocks) recordActivity(models, {
        actorId: req.user._id, targetId: updated._id, targetType: 'tournament',
        action: 'tournament_blocks_released', before: JSON.stringify({ activeBlocks: releasedBlocks }),
        after: JSON.stringify({ status: nextStatus }),
      });
      recordActivity(models, {
        actorId: req.user._id, targetId: updated._id,
        targetType: 'tournament', action: 'tournament_updated',
      });
      res.json({ data: updated });
    },

    deleteTournamentById: async (req, res) => {
      const tournament = await tournamentAccess(models, req.user, req.params.id);
      if (tournament.status !== 'draft') fail(409, 'CONFLICT', 'Only draft tournaments can be deleted');
      await connection.transaction(async session => {
        await models.tournaments.deleteOne({ _id: tournament._id }, { session });
        await models.tournament_categories.deleteMany({ tournamentId: tournament._id }, { session });
        await models.tournament_organizers.deleteMany({ tournamentId: tournament._id }, { session });
      });
      recordActivity(models, {
        actorId: req.user._id, targetId: tournament._id,
        targetType: 'tournament', action: 'tournament_deleted', reason: tournament.name,
      });
      res.status(204).end();
    },

    // ── Organizer: archive finished tournaments ─────────────────────────────

    patchTournamentArchive: async (req, res) => {
      const tournament = await tournamentAccess(models, req.user, req.params.id);
      if (req.input.archived) {
        if (!['cancelled', 'completed'].includes(tournament.status)) {
          fail(409, 'CONFLICT', 'Only cancelled or completed tournaments can be archived');
        }
        if (tournament.archivedAt) fail(409, 'CONFLICT', 'Tournament is already archived');
      } else if (!tournament.archivedAt) {
        fail(409, 'CONFLICT', 'Tournament is not archived');
      }
      const updated = await models.tournaments.findOneAndUpdate(
        { _id: tournament._id },
        req.input.archived ? { $set: { archivedAt: new Date() } } : { $unset: { archivedAt: 1 } },
        { new: true },
      ).lean();
      recordActivity(models, {
        actorId: req.user._id, targetId: tournament._id,
        targetType: 'tournament', action: req.input.archived ? 'tournament_archived' : 'tournament_unarchived',
      });
      res.json({ data: updated });
    },

    // ── Organizer: tournament images (poster, GCash QR) ───────────────────────

    postTournamentPoster: async (req, res) => {
      const tournament = await tournamentAccess(models, req.user, req.params.id);
      if (tournament.status !== 'draft') fail(409, 'CONFLICT', 'Only draft tournaments can have their details edited');
      if (!req.file) fail(422, 'VALIDATION_ERROR', 'Choose a poster image to upload');
      let image;
      try {
        image = await storeTournamentImage({
          connection, file: req.file, tournamentId: tournament._id, kind: 'poster',
        });
      } catch (error) {
        if (error?.code === 'INVALID_IMAGE') fail(422, 'INVALID_IMAGE', error.message);
        throw error;
      }
      const updated = await models.tournaments.findOneAndUpdate(
        { _id: tournament._id },
        { $set: {
          posterImage: image,
          posterUrl: `/api/tournaments/${tournament._id}/poster/content`,
        } },
        { new: true, runValidators: true },
      ).lean();
      await removeTournamentImage(connection, tournament.posterImage?.fileId);
      recordActivity(models, {
        actorId: req.user._id, targetId: tournament._id,
        targetType: 'tournament', action: 'tournament_poster_uploaded',
      });
      res.status(201).json({ data: updated });
    },

    getTournamentPosterContent: async (req, res) => {
      const tournament = await viewableTournament(models, req.user, id.parse(req.params.id));
      if (!tournament.posterImage?.fileId) fail(404, 'NOT_FOUND', 'No poster uploaded for this tournament');
      res.set({
        'Content-Type': tournament.posterImage.contentType,
        'Content-Disposition': `inline; filename="${String(tournament.posterImage.originalName || 'poster').replace(/["\r\n]/g, '')}"`,
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      });
      openTournamentMediaStream(connection, tournament.posterImage.fileId).on('error', () => {
        if (!res.headersSent) res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Poster file not found' } });
        else res.destroy();
      }).pipe(res);
    },

    postTournamentPaymentQr: async (req, res) => {
      const tournament = await tournamentAccess(models, req.user, req.params.id);
      if (tournament.status !== 'draft') fail(409, 'CONFLICT', 'Only draft tournaments can have their details edited');
      if (!req.file) fail(422, 'VALIDATION_ERROR', 'Choose a GCash QR image to upload');
      let image;
      try {
        image = await storeTournamentImage({
          connection, file: req.file, tournamentId: tournament._id, kind: 'payment_qr',
        });
      } catch (error) {
        if (error?.code === 'INVALID_IMAGE') fail(422, 'INVALID_IMAGE', error.message);
        throw error;
      }
      const updated = await models.tournaments.findOneAndUpdate(
        { _id: tournament._id },
        { $set: {
          'payment.qrImage': image,
          'payment.gcashQrUrl': `/api/tournaments/${tournament._id}/payment-qr/content`,
        } },
        { new: true, runValidators: true },
      ).lean();
      await removeTournamentImage(connection, tournament.payment?.qrImage?.fileId);
      recordActivity(models, {
        actorId: req.user._id, targetId: tournament._id,
        targetType: 'tournament', action: 'tournament_qr_uploaded',
      });
      res.status(201).json({ data: updated });
    },

    getTournamentPaymentQrContent: async (req, res) => {
      const tournament = await viewableTournament(models, req.user, id.parse(req.params.id));
      if (!tournament.payment?.qrImage?.fileId) fail(404, 'NOT_FOUND', 'No GCash QR uploaded for this tournament');
      res.set({
        'Content-Type': tournament.payment.qrImage.contentType,
        'Content-Disposition': `inline; filename="${String(tournament.payment.qrImage.originalName || 'gcash-qr').replace(/["\r\n]/g, '')}"`,
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      });
      openTournamentMediaStream(connection, tournament.payment.qrImage.fileId).on('error', () => {
        if (!res.headersSent) res.status(404).json({ error: { code: 'NOT_FOUND', message: 'QR file not found' } });
        else res.destroy();
      }).pipe(res);
    },

    // ── Organizer: categories ─────────────────────────────────────────────────

    listCategories: async (req, res) => {
      const tournamentId = id.parse(req.params.id);
      const isPublic = await models.tournaments.exists({ _id: tournamentId, status: { $in: publicStatuses } });
      if (!isPublic) {
        // Must be an organizer of this tournament to list its categories in draft
        await tournamentAccess(models, req.user, tournamentId);
      }
      const categories = await models.tournament_categories.find({ tournamentId }).lean();
      const tournament = await models.tournaments.findById(tournamentId).select('schedulePublishedAt scoringSettings').lean();
      const started = await models.matches.distinct('categoryId', { tournamentId, $or:[{status:{$in:['live','completed','walkover']}},{scoreState:{$ne:null}}] });
      const startedIds = new Set(started.map(String));
      res.json({ data: categories.map(c => ({ ...c, stageFormats:c.stageFormats ?? {
        bracket: stageRules(c,tournament,{stage:'group'}), knockout:stageRules(c,tournament,{stage:'knockout'}) },
      scoringLockReason:tournament.schedulePublishedAt ? 'The schedule is published.' : startedIds.has(String(c._id)) ? 'A match in this category has started.' : null })) });
    },

    createCategory: async (req, res) => {
      const tournamentId = id.parse(req.params.id);
      const tournament = await tournamentAccess(models, req.user, tournamentId);
      if (tournament.status !== 'draft') {
        fail(409, 'CONFLICT', 'Categories can only be added to draft tournaments');
      }
      assertCategoryForSport(tournament, req.input);
      const category = await models.tournament_categories.create({ stageFormats: defaultStageFormats(tournament) ?? { bracket: bestOfThree, knockout: bestOfThree }, ...req.input, tournamentId });
      res.status(201).json({ data: category });
    },

    /**
     * Draft tournaments edit freely. After publishing, edits must not invalidate existing
     * entries: eligibility rules freeze once anyone has entered, the slot limit cannot drop
     * below the slots already held, and a draft draw must be regenerated after format changes.
     */
    updateCategory: async (req, res) => {
      const tournamentId = id.parse(req.params.id);
      const tournament = await tournamentAccess(models, req.user, tournamentId);
      if (!CATEGORY_EDITABLE_STATUSES.includes(tournament.status) && !(tournament.status === 'ongoing' && Object.keys(req.input).every(k=>k==='stageFormats'))) {
        fail(409, 'CONFLICT', 'Categories can only be edited before the tournament starts');
      }
      const categoryId = id.parse(req.params.catId);
      const existing = await models.tournament_categories.findOne({ _id: categoryId, tournamentId }).lean();
      if (!existing) fail(404, 'NOT_FOUND', 'Category not found');

      // An unset flag and `false` mean the same thing, so the form resending defaults is not a change.
      const plain = value => (value === undefined || value === false || value === '' ? null : value);
      const changed = Object.keys(req.input)
        .filter(field => JSON.stringify(plain(req.input[field])) !== JSON.stringify(plain(existing[field])));
      const scoringOnly = changed.length > 0 && changed.every(field => field === 'stageFormats');
      assertCategoryForSport(tournament, req.input);
      if (changed.includes('stageFormats')) {
        const reason = await scoringLockReason(models, tournament, categoryId);
        if (reason) fail(409, 'SCORING_LOCKED', reason);
      }
      if (existing.drawStatus === 'locked' && !scoringOnly) fail(409, 'CONFLICT', 'Locked draw categories cannot be edited');
      const published = tournament.status !== 'draft';
      let regenerateDraw = false;
      if (published) {
        const eligibility = changed.filter(field => CATEGORY_ELIGIBILITY_FIELDS.includes(field));
        if (eligibility.length) {
          const entered = await models.tournament_registrations.countDocuments({ categoryId, status: { $in: LIVE_ENTRY_STATUSES } });
          if (entered) {
            fail(409, 'CATEGORY_HAS_ENTRIES', `Type, gender, age group and the birth-certificate rule cannot change after players have entered (${entered} ${entered === 1 ? 'entry' : 'entries'}).`);
          }
        }
        if (changed.includes('slotLimit')) {
          const held = await slotCount(models, categoryId);
          if (req.input.slotLimit < held) fail(409, 'CONFLICT', `The slot limit cannot be below the ${held} entries already holding a slot.`);
        }
        regenerateDraw = changed.some(field => CATEGORY_DRAW_FIELDS.includes(field))
          && Boolean(await models.matches.exists({ categoryId }));
      }
      const updateCategory = session => models.tournament_categories.findOneAndUpdate(
        { _id: categoryId, tournamentId, ...(scoringOnly ? {} : { drawStatus: { $ne: 'locked' } }) },
        { $set:req.input, ...(changed.includes('stageFormats') ? { $unset:{legacyRoundFormats:''} } : {}) },
        { new:true, runValidators:true, session },
      );
      const category = changed.includes('stageFormats') ? await connection.transaction(async session => {
        const current = await models.tournaments.findOneAndUpdate({_id:tournamentId,schedulePublishedAt:null},
          {$inc:{scheduleRevision:1}},{new:true,session}).lean();
        if (!current) fail(409,'SCORING_LOCKED','The schedule is published.');
        const reason = await scoringLockReason(models,current,categoryId,session);
        if (reason) fail(409,'SCORING_LOCKED',reason);
        return updateCategory(session);
      }) : await updateCategory(null);
      if (!category) fail(409, 'CONFLICT', 'The category changed; reload and try again');
      if (published && changed.length) {
        recordActivity(models, {
          actorId: req.user._id, targetId: categoryId, targetType: 'tournament_category',
          action: 'category_settings_changed', reason: `Changed ${changed.join(', ')}`,
          before: JSON.stringify(Object.fromEntries(changed.map(field => [field, existing[field] ?? null]))),
          after: JSON.stringify(Object.fromEntries(changed.map(field => [field, req.input[field] ?? null]))),
        });
      }
      res.json({ data: category, meta: { changed, regenerateDraw } });
    },

    deleteCategory: async (req, res) => {
      const tournamentId = id.parse(req.params.id);
      const tournament = await tournamentAccess(models, req.user, tournamentId);
      if (tournament.status !== 'draft') fail(409, 'CONFLICT', 'Only draft tournament categories can be deleted');
      const categoryId = id.parse(req.params.catId);
      const existing = await models.tournament_categories.findOne({ _id: categoryId, tournamentId }).select('drawStatus').lean();
      if (existing?.drawStatus === 'locked') fail(409, 'CONFLICT', 'Locked draw categories cannot be deleted');
      const result = await models.tournament_categories.deleteOne({
        _id: categoryId, tournamentId, drawStatus: { $ne: 'locked' },
      });
      if (!result.deletedCount) fail(404, 'NOT_FOUND', 'Category not found');
      res.status(204).end();
    },

    cancelCategory: async (req, res) => {
      const tournamentId = id.parse(req.params.id);
      const categoryId = id.parse(req.params.catId);
      const withdrawals = createWithdrawalsService(models, connection, config);
      const data = await withdrawals.cancelCategory(req.user, tournamentId, categoryId, req.input);
      recordActivity(models, {
        actorId: req.user._id, targetId: categoryId,
        targetType: 'tournament_category', action: 'category_cancelled',
      });
      res.json({ data });
    },

    // ── Organizer: co-manager direct add ─────────────────────────────────────

    addCoManager: async (req, res) => {
      const tournamentId = id.parse(req.params.id);
      await tournamentAccess(models, req.user, tournamentId, true); // main only
      const targetId = id.parse(req.input.userId);
      if (sameId(req.user._id, targetId)) fail(409, 'CONFLICT', 'You are already the main organizer');
      const target = await models.users.findOne({ _id: targetId, status: 'active', roles: 'player' }).lean();
      if (!target) fail(404, 'NOT_FOUND', 'Active player account not found');
      assertVerifiedPlayer(target, 'granting co-organizer access');
      const link = await models.tournament_organizers.findOneAndUpdate(
        { tournamentId, userId: targetId },
        {
          $set: { role: 'co', status: 'active' },
          $unset: { revokedAt: 1, revokedBy: 1 },
          $setOnInsert: { createdAt: new Date() },
        },
        { upsert: true, new: true, runValidators: true },
      );
      await models.users.updateOne({ _id: targetId }, { $addToSet: { roles: 'tournament_organizer' } });
      recordActivity(models, {
        actorId: req.user._id, targetId: link.userId,
        targetType: 'user', action: 'organizer_added',
      });
      res.status(201).json({ data: link });
    },

    // ── User search (for co-manager lookup) ───────────────────────────────────

    searchUsers: async (req, res) => {
      const { q } = z.object({ q: text.max(100) }).parse(req.query);
      // Organizers only (co-manager search). Escaped pattern; name, team and email only:
      // never address, birthdate, phone, documents or verification fields.
      const regex = { $regex: q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
      const users = await models.users.find({
        status: 'active', roles: 'player',
        $or: [{ 'profile.firstName': regex }, { 'profile.lastName': regex }, { 'profile.suffix': regex }, { email: regex }],
      }).select('email profile.firstName profile.lastName profile.suffix profile.team').limit(20).lean();
      res.json({ data: users });
    },

    // ── Registrations (existing; entry form is a future slice) ───────────────

    getRegistrations: (req, res) =>
      list(models.tournament_registrations, { playerIds: req.user._id }, req, res),

    /** Every entry across the tournaments this organizer manages (admin sees all). */
    getOrganizerRegistrations: async (req, res) => {
      const query = z.object({
        page: z.coerce.number().int().min(1).max(100000).default(1),
        limit: z.coerce.number().int().min(1).max(100).default(50),
        status: z.string().trim().max(40).optional(),
        tournamentId: id.optional(),
      }).parse(req.query);

      const managedIds = isAdmin(req.user)
        ? await models.tournaments.distinct('_id')
        : await models.tournament_organizers
          .find({ userId: req.user._id, status: { $ne: 'revoked' } })
          .distinct('tournamentId');

      let tournamentFilter = { $in: managedIds };
      if (query.tournamentId) {
        if (!managedIds.some(value => String(value) === query.tournamentId)) {
          fail(403, 'FORBIDDEN', 'You do not manage that tournament');
        }
        tournamentFilter = query.tournamentId;
      }

      const filter = {
        tournamentId: tournamentFilter, status: { $ne: 'pending_partner' },
        organizerHiddenAt: { $exists: false },
      };
      if (query.status && query.status !== 'pending_partner') filter.status = query.status;

      await expirePartnerInvites(models, config, {
        tournamentId: query.tournamentId ? query.tournamentId : { $in: managedIds },
      });

      // An entry that still holds a slot stays listed so the organizer can act on it.
      Object.assign(filter, await withoutDeletedEntries(models, { tournamentId: tournamentFilter }, { status: { $nin: LIVE_ENTRY_STATUSES } }));

      const [entries, total, pendingPartnerCount] = await Promise.all([
        models.tournament_registrations.find(filter).select(registrationSelect)
          .sort({ submittedAt: -1, createdAt: -1, _id: -1 })
          .skip((query.page - 1) * query.limit).limit(query.limit).lean(),
        models.tournament_registrations.countDocuments(filter),
        models.tournament_registrations.countDocuments({
          tournamentId: tournamentFilter, status: 'pending_partner',
        }),
      ]);

      res.json({
        data: await presentRegistrations(models, entries),
        meta: { page: query.page, limit: query.limit, total, pendingPartnerCount },
      });
    },

    /** Full review screen for one entry, including document metadata and screening flags. */
    getOrganizerRegistration: async (req, res) => {
      const entry = await models.tournament_registrations.findById(id.parse(req.params.id)).lean();
      if (!entry) fail(404, 'NOT_FOUND', 'Registration not found');
      const tournament = await tournamentAccess(models, req.user, entry.tournamentId);
      const [category, users] = await Promise.all([
        entry.categoryId
          ? models.tournament_categories.findById(entry.categoryId).select(CATEGORY_REVIEW_FIELDS).lean()
          : null,
        models.users.find({
          _id: { $in: [...(entry.playerIds ?? []), entry.partnerId, entry.submittedBy, entry.decidedBy].filter(Boolean) },
        }).select('email profile').lean(),
      ]);
      const userById = new Map(users.map(user => [String(user._id), user]));
      res.json({
        data: await presentRegistrationDetail(
          models, entry, tournament, category, users, userById.get(String(entry.decidedBy)),
        ),
      });
    },

    /** Hide a cancelled entry from the organizer Entries list without deleting history. */
    archiveOrganizerRegistration: async (req, res) => {
      const entry = await models.tournament_registrations.findById(id.parse(req.params.id)).lean();
      if (!entry) fail(404, 'NOT_FOUND', 'Registration not found');
      await tournamentAccess(models, req.user, entry.tournamentId);
      if (entry.status !== 'cancelled') fail(409, 'CONFLICT', 'Only cancelled entries can be removed from this list');
      if (entry.organizerHiddenAt) {
        return res.json({ data: { id: String(entry._id), hiddenAt: entry.organizerHiddenAt } });
      }
      const hiddenAt = new Date();
      const updated = await models.tournament_registrations.findOneAndUpdate(
        { _id: entry._id, status: 'cancelled', organizerHiddenAt: { $exists: false } },
        { $set: { organizerHiddenAt: hiddenAt } },
        { new: true },
      ).lean();
      if (!updated) fail(409, 'CONFLICT', 'This entry changed; reload and try again');
      recordActivity(models, {
        actorId: req.user._id, targetId: entry._id, targetType: 'registration',
        action: 'cancelled_entry_hidden', reason: 'Cancelled entry hidden from organizer list',
        before: JSON.stringify({ organizerHiddenAt: null }),
        after: JSON.stringify({ organizerHiddenAt: hiddenAt }),
      });
      res.json({ data: { id: String(updated._id), hiddenAt } });
    },

    /** Approve or reject an entry under review. Only UNDER_REVIEW can be decided. */
    decideOrganizerRegistration: async (req, res) => {
      const entry = await models.tournament_registrations.findById(id.parse(req.params.id)).lean();
      if (!entry) fail(404, 'NOT_FOUND', 'Registration not found');
      const tournament = await tournamentAccess(models, req.user, entry.tournamentId);
      if (entry.status !== 'under_review') {
        fail(409, 'CONFLICT', 'Only entries under review can be approved or rejected');
      }

      const approving = req.input.action === 'approve';
      // Overdue approvals must release their slots before capacity is counted.
      await runDuePaymentJobs({ models, config });
      const category = entry.categoryId
        ? await models.tournament_categories.findById(entry.categoryId).select(CATEGORY_REVIEW_FIELDS).lean()
        : null;
      if (approving && category?.type === 'doubles' && entry.partnerStatus !== 'accepted') {
        fail(409, 'CONFLICT', 'The doubles partner has not accepted the invite yet');
      }

      const users = await models.users.find({ _id: { $in: entry.playerIds } })
        .select('email profile').lean();
      const byId = new Map(users.map(user => [String(user._id), user]));
      const orderedUsers = (entry.playerIds ?? []).map(playerId => byId.get(String(playerId))).filter(Boolean);
      const rejectionReason = req.input.rejectionReason ?? '';
      const rejectionLabel = REJECTION_REASONS[rejectionReason] ?? '';
      if (!approving && !rejectionLabel) {
        fail(422, 'VALIDATION_ERROR', 'Choose a valid rejection reason');
      }
      if (!approving && GUEST_DOCUMENT_REJECTION_REASONS.includes(rejectionReason)) {
        const guestIndex = req.input.guestIndex;
        if (guestIndex === undefined || !entry.guests?.[guestIndex]) {
          fail(422, 'VALIDATION_ERROR', 'Choose which guest needs to fix their document');
        }
      } else if (!approving && DOCUMENT_REJECTION_REASONS.includes(rejectionReason)) {
        const playerId = req.input.playerId;
        if (!playerId || !entry.playerIds.some(value => String(value) === playerId)) {
          fail(422, 'VALIDATION_ERROR', 'Choose which player needs to fix their document');
        }
        const allVerified = orderedUsers.length > 0 && orderedUsers.every(player => (player.profile?.verificationStatus ?? 'none') === 'verified');
        if (allVerified) {
          fail(422, 'DOCUMENT_VERIFIED', 'These players are verified Tournament Players. Use an eligibility reason (age group, level, limit or partner) instead of an ID or birth-certificate reason.');
        }
      }

      let entryCode = null;
      if (approving) {
        for (let attempt = 0; attempt < 5 && !entryCode; attempt += 1) {
          const candidate = generateEntryCode();
          if (!await models.tournament_registrations.exists({ entryCode: candidate })) entryCode = candidate;
        }
        if (!entryCode) fail(409, 'CONFLICT', 'Could not issue a unique entry code; try again');
      }

      const now = new Date();
      const paymentDeadline = tournament.payment?.paymentDeadline
        ? new Date(tournament.payment.paymentDeadline) : null;
      let updated;
      try {
        updated = await connection.transaction(async (session) => {
          if (approving) {
            if (!category) fail(422, 'VALIDATION_ERROR', 'This registration has no category to approve');
            const occupied = await slotCount(models, entry.categoryId, session);
            if (occupied >= category.slotLimit) {
              fail(409, 'CATEGORY_FULL', 'This category is already full');
            }
          }

          const update = approving ? {
            status: 'approved', decision: 'approved',
            decidedBy: req.user._id, decidedAt: now, approvedAt: now,
            entryCode, paymentDeadline,
            $unset: { rejectionReason: 1, rejectionNote: 1 },
          } : {
            status: 'rejected', decision: 'rejected',
            decidedBy: req.user._id, decidedAt: now, rejectedAt: now,
            rejectionReason,
            ...(req.input.note ? { rejectionNote: req.input.note } : {}),
          };
          const filter = { _id: entry._id, status: 'under_review' };
          if (approving && category?.type === 'doubles') filter.partnerStatus = 'accepted';
          const result = await models.tournament_registrations.findOneAndUpdate(
            filter, update, { new: true, session, runValidators: true },
          );
          if (!result) {
            fail(409, 'CONFLICT', 'This entry was already decided or changed; refresh and retry');
          }
          await models.tournaments.updateOne(
            { _id: entry.tournamentId }, { $inc: { registrationRevision: 1 } }, { session },
          );

          // Tournament Player verification is decided by the Super Admin, never by entry approval.
          return result;
        });
      } catch (error) {
        if (error?.code === 11000) fail(409, 'CONFLICT', 'Entry code collision; try again');
        throw error;
      }

      const guestNames = (entry.guests ?? []).map(guest => {
        const middle = guest.middleName ? ` ${guest.middleName}` : '';
        const suffix = guest.suffix ? ` ${guest.suffix}` : '';
        return `${guest.firstName ?? ''}${middle} ${guest.lastName ?? ''}${suffix}`.trim().replace(/\s+/g, ' ');
      });
      const playerNames = [...orderedUsers.map(user =>
        playerName(user.profile) || user.email), ...guestNames].join(' & ') || 'Guest entry';
      const deadlineText = paymentDeadline
        ? new Intl.DateTimeFormat('en-PH', { timeZone: 'Asia/Manila', dateStyle: 'medium' })
          .format(paymentDeadline)
        : 'the deadline set by the organizer';
      const rejectionText = [rejectionLabel, req.input.note].filter(Boolean).join(' — ');
      await Promise.all((entry.playerIds ?? []).map(playerId => notifyPlayer(models, {
        userId: playerId,
        title: approving ? 'Entry approved' : 'Entry rejected',
        message: approving
          ? `Your entry for ${tournament.name} was approved. Entry code ${entryCode}. Pay by ${deadlineText}.`
          : `Your entry for ${tournament.name} was rejected: ${rejectionText}. You can correct the issue and enter again.`,
        registrationId: entry._id,
        tournamentId: entry.tournamentId,
      })));

      const letter = buildDecisionEmail({
        decision: approving ? 'approved' : 'rejected',
        entryCode: approving ? entryCode : '',
        playerNames,
        tournamentName: tournament.name,
        category,
        teamName: entry.teamName,
        amount: entry.amount,
        currency: entry.currency || 'PHP',
        paymentDeadline: approving ? paymentDeadline : null,
        payment: tournament.payment ?? {},
        contactPerson: tournament.contactPerson ?? {},
        rejectionReason: rejectionLabel,
        rejectionNote: req.input.note ?? '',
      });
      const recipients = [...new Set((await Promise.all(
        orderedUsers.map(user => contactEmail(models, user._id)),
      )).filter(Boolean))];
      await Promise.all(recipients.map(to => deliverTournamentEmail(models, config, {
        to, subject: letter.subject, textContent: letter.textContent,
      })));

      recordActivity(models, {
        actorId: req.user._id,
        targetId: entry._id,
        targetType: 'registration',
        action: approving ? 'entry_approved' : 'entry_rejected',
        reason: approving
          ? `Approved with entry code ${entryCode}`
          : `Rejected: ${rejectionText}`,
        before: JSON.stringify({ status: entry.status, decision: entry.decision ?? null }),
        after: JSON.stringify({ status: updated.status, decision: updated.decision, entryCode: updated.entryCode ?? null }),
      });

      const [presented] = await presentRegistrations(models, [updated]);
      res.json({ data: presented });
    },

    /** Organizer edits guest details until the entry is approved; frozen after (audited). */
    patchOrganizerRegistrationGuest: async (req, res) => {
      const entry = await models.tournament_registrations.findById(id.parse(req.params.id)).lean();
      if (!entry) fail(404, 'NOT_FOUND', 'Registration not found');
      await tournamentAccess(models, req.user, entry.tournamentId);
      const index = Number(req.params.index);
      const guest = entry.guests?.[index];
      if (!guest) fail(404, 'NOT_FOUND', 'Guest not found on this entry');
      if (['approved', 'active'].includes(entry.status)) {
        fail(409, 'GUEST_FROZEN', 'Guest details freeze once the entry is approved');
      }
      const patch = { ...guest };
      for (const [key, value] of Object.entries(req.input)) {
        if (value !== undefined && key !== 'team') patch[key] = value;
      }
      if (req.input.team !== undefined) {
        const resolved = await resolveTeam(models, req.input.team ?? '');
        patch.teamName = resolved.team || 'None';
        patch.teamKey = resolved.teamKey;
      }
      const guests = (entry.guests ?? []).map((item, position) => position === index ? patch : item);
      const updated = await models.tournament_registrations.findOneAndUpdate(
        { _id: entry._id, status: { $nin: ['approved', 'active'] } },
        { $set: { guests } },
        { new: true },
      ).lean();
      if (!updated) fail(409, 'CONFLICT', 'This entry changed; reload and try again');
      recordActivity(models, {
        actorId: req.user._id, targetId: entry._id, targetType: 'registration', action: 'guest_updated',
        reason: `Guest ${index} details edited`,
        before: JSON.stringify(guest), after: JSON.stringify(patch),
      });
      const [presented] = await presentRegistrations(models, [updated]);
      res.json({ data: presented });
    },

    /** Short-lived, manager-scoped access to a document attached to this entry. */
    getOrganizerRegistrationDocumentUrl: async (req, res) => {
      const entry = await models.tournament_registrations.findById(id.parse(req.params.id)).lean();
      if (!entry) fail(404, 'NOT_FOUND', 'Registration not found');
      await tournamentAccess(models, req.user, entry.tournamentId);
      const document = await models.player_documents.findOne({
        _id: id.parse(req.params.documentId),
        userId: { $in: entry.playerIds },
      }).lean();
      if (!document) fail(404, 'NOT_FOUND', 'Document not found for this entry');
      const { token, expires } = signedManagerDocumentToken(config, {
        managerId: req.user._id, documentId: document._id,
      });
      res.json({ data: {
        url: `/api/organizer/registrations/${entry._id}/documents/${document._id}/content?token=${encodeURIComponent(token)}`,
        expiresAt: new Date(expires * 1000),
      } });
    },

    /** Stream a private document after checking manager scope and the signed token. */
    getOrganizerRegistrationDocumentContent: async (req, res) => {
      const entry = await models.tournament_registrations.findById(id.parse(req.params.id)).lean();
      if (!entry) fail(404, 'NOT_FOUND', 'Registration not found');
      await tournamentAccess(models, req.user, entry.tournamentId);
      const document = await models.player_documents.findOne({
        _id: id.parse(req.params.documentId),
        userId: { $in: entry.playerIds },
      }).lean();
      if (!document) fail(404, 'NOT_FOUND', 'Document not found for this entry');
      if (!verifyManagerDocumentToken(config, {
        managerId: req.user._id, documentId: document._id, token: req.query.token,
      })) {
        fail(403, 'FORBIDDEN', 'This document link is invalid or expired');
      }
      recordActivity(models, {
        actorId: req.user._id, targetId: document.userId, targetType: 'user',
        action: 'document_viewed',
        reason: `${DOCUMENT_LABELS[document.kind] ?? document.kind} (entry ${entry._id})`,
      });
      res.set({
        'Content-Type': document.contentType,
        'Content-Disposition': `inline; filename="${String(document.originalName || document.kind).replace(/["\r\n]/g, '')}"`,
        'Cache-Control': 'private, no-store',
      });
      openDocumentStream(connection, document.fileId).on('error', () => {
        if (!res.headersSent) res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Document file not found' } });
        else res.destroy();
      }).pipe(res);
    },

    getTournamentsByIdRegistrations: async (req, res) => {
      await tournamentAccess(models, req.user, req.params.id);
      await list(models.tournament_registrations, {
        tournamentId: req.params.id, organizerHiddenAt: { $exists: false },
      }, req, res);
    },

    postTournamentsByIdRegistrations: (_req, res) => {
      res.status(501).json({ error: { code: 'NOT_IMPLEMENTED', message: 'Entry form is in a future slice' } });
    },

    // ── Organizer role requests (existing) ───────────────────────────────────

    postOrganizerRequests: async (req, res) => {
      assertVerifiedPlayer(req.user);
      const request = await connection.transaction(async session => {
        await models.users.updateOne({ _id: req.user._id }, { $inc: { requestRevision: 1 } }, { session });
        if (await models.organizer_requests.exists({ playerId: req.user._id, status: 'pending' }).session(session)) {
          fail(409, 'CONFLICT', 'A request is already pending');
        }
        const [created] = await models.organizer_requests.create(
          [{ playerId: req.user._id, message: req.input.message, sport: req.input.sport, status: 'pending' }],
          { session },
        );
        return created;
      });
      recordActivity(models, {
        actorId: req.user._id, targetId: request._id,
        targetType: 'user', action: 'organizer_requested',
      });
      res.status(201).json({ data: request });
    },

    getOrganizerRequests: async (req, res) => {
      const reviewer = req.user.roles.includes('staff') || isAdmin(req.user);
      // Reviewers see who asked plus their Tournament Player verification state;
      // a player only ever lists their own requests.
      const withNames = async rows => {
        const players = await models.users.find({ _id: { $in: rows.map(row => row.playerId) } }).select('profile.firstName profile.lastName profile.suffix profile.verificationStatus profile.tournamentPlayerId').lean();
        const byId = new Map(players.map(player => [String(player._id), player]));
        return rows.map(row => {
          const player = byId.get(String(row.playerId));
          return {
            ...row,
            playerName: player ? playerName(player.profile) : 'Deleted player',
            verificationStatus: player?.profile?.verificationStatus ?? 'none',
            tournamentPlayerId: player?.profile?.tournamentPlayerId ?? '',
          };
        });
      };
      const filter = reviewer
        ? { playerId: { $nin: await deletedUserIds(models, await models.organizer_requests.distinct('playerId')) } }
        : { playerId: req.user._id };
      return list(models.organizer_requests, filter, req, res, undefined, undefined, reviewer ? withNames : undefined);
    },

    patchOrganizerRequestsById: async (req, res) => {
      const request = await connection.transaction(async session => {
        const resolved = await models.organizer_requests.findOneAndUpdate(
          { _id: id.parse(req.params.id), status: 'pending' },
          { $set: {
            status: req.input.status, reviewedBy: req.user._id, resolvedAt: new Date(),
            ...(req.input.status === 'rejected' && req.input.reason ? { rejectionReason: req.input.reason } : {}),
          } },
          { new: true, session },
        );
        if (!resolved) fail(409, 'CONFLICT', 'Request is missing or already resolved');
        if (resolved.status === 'approved') {
          const player = await models.users.findById(resolved.playerId).select('profile').session(session).lean();
          assertVerifiedPlayer(player);
          const sport = resolved.sport ?? 'badminton';
          await models.users.updateOne(
            { _id: resolved.playerId },
            { $addToSet: { roles: 'tournament_organizer' }, $set: { organizerSport: sport } },
            { session },
          );
          await models.notifications.create([{
            userId: resolved.playerId, type: 'system', channel: 'in_app',
            title: 'Organizer request approved',
            message: `You are now a ${sport} organizer. Open your organizer dashboard to create ${sport} tournaments.`,
            actionUrl: '/player/organizer', createdAt: new Date(),
          }], { session });
        } else {
          await models.notifications.create([{
            userId: resolved.playerId, type: 'system', channel: 'in_app',
            title: 'Organizer request not approved',
            message: `Your ${resolved.sport ?? 'badminton'} organizer request was not approved.${resolved.rejectionReason ? ` Reason: ${resolved.rejectionReason}` : ''} You can send a new request.`,
            actionUrl: '/player/organizer', createdAt: new Date(),
          }], { session });
        }
        return resolved;
      });
      recordActivity(models, {
        actorId: req.user._id, targetId: request._id,
        targetType: 'user', action: `organizer_${request.status}`,
        reason: `Organizer request ${request.status}`,
      });
      res.json({ data: request });
    },

    // ── Invite codes (existing) ───────────────────────────────────────────────

    postTournamentsByIdInvites: async (req, res) => {
      await tournamentAccess(models, req.user, req.params.id, true);
      const invite = await models.organizer_invites.create({
        tournamentId: req.params.id, createdBy: req.user._id,
        code: String(randomInt(100000, 1000000)), status: 'active',
        expiresAt: new Date(Date.now() + 86400000),
      });
      recordActivity(models, {
        actorId: req.user._id, targetId: invite.tournamentId,
        targetType: 'tournament', action: 'invite_issued',
      });
      res.status(201).json({ data: { id: invite._id, code: invite.code, expiresAt: invite.expiresAt } });
    },

    getTournamentsByIdInvites: async (req, res) => {
      await tournamentAccess(models, req.user, req.params.id, true);
      await list(models.organizer_invites, { tournamentId: id.parse(req.params.id) }, req, res, '-code');
    },

    revokeTournamentInvite: async (req, res) => {
      const tournamentId = id.parse(req.params.id);
      await tournamentAccess(models, req.user, tournamentId, true);
      const invite = await models.organizer_invites.findOneAndUpdate(
        { _id: id.parse(req.params.inviteId), tournamentId, status: 'active' },
        { $set: { status: 'revoked', revokedBy: req.user._id, revokedAt: new Date() } },
        { new: true },
      );
      if (!invite) fail(409, 'CONFLICT', 'Invitation missing or no longer active');
      recordActivity(models, {
        actorId: req.user._id, targetId: invite.tournamentId,
        targetType: 'tournament', action: 'invite_revoked',
      });
      res.json({ data: { id: invite._id, status: invite.status } });
    },

    getTournamentOrganizers: async (req, res) => {
      await tournamentAccess(models, req.user, req.params.id, true);
      const organizers = await models.tournament_organizers
        .find({ tournamentId: id.parse(req.params.id), status: { $ne: 'revoked' } })
        .lean();
      const users = organizers.length
        ? await models.users
          .find({ _id: { $in: organizers.map(o => o.userId) } })
          .select('email profile roles status')
          .lean()
        : [];
      const userById = new Map(users.map(u => [String(u._id), u]));
      res.json({ data: organizers.map(o => ({ ...o, user: userById.get(String(o.userId)) ?? null })) });
    },

    revokeTournamentOrganizer: async (req, res) => {
      const tournamentId = id.parse(req.params.id);
      await tournamentAccess(models, req.user, tournamentId, true);
      if (sameId(req.user._id, req.params.userId)) fail(409, 'CONFLICT', 'Cannot remove yourself');
      const link = await models.tournament_organizers.findOneAndUpdate(
        { tournamentId, userId: id.parse(req.params.userId), role: 'co', status: { $ne: 'revoked' } },
        { $set: { status: 'revoked', revokedBy: req.user._id, revokedAt: new Date() } },
        { new: true },
      );
      if (!link) fail(409, 'CONFLICT', 'Active co-organizer assignment not found');
      recordActivity(models, {
        actorId: req.user._id, targetId: link.userId,
        targetType: 'user', action: 'organizer_revoked',
      });
      res.json({ data: link });
    },

    postInvitesRedeem: async (req, res) => {
      assertVerifiedPlayer(req.user, 'redeeming a co-organizer code');
      const link = await connection.transaction(async session => {
        const invite = await models.organizer_invites.findOneAndUpdate(
          { code: req.input.code, status: 'active', expiresAt: { $gt: new Date() } },
          { $set: { status: 'redeemed', redeemedBy: req.user._id, redeemedAt: new Date() } },
          { new: true, session },
        );
        if (!invite) fail(409, 'CONFLICT', 'Code is invalid, expired, or already redeemed');
        if (await models.tournament_organizers.exists({
          tournamentId: invite.tournamentId, userId: req.user._id, status: { $ne: 'revoked' },
        }).session(session)) {
          fail(409, 'CONFLICT', 'You already organize this tournament');
        }
        const created = await models.tournament_organizers.findOneAndUpdate(
          { tournamentId: invite.tournamentId, userId: req.user._id },
          {
            $set: { role: 'co', status: 'active', invitedBy: invite.createdBy },
            $unset: { revokedAt: 1, revokedBy: 1 },
            $setOnInsert: { createdAt: new Date() },
          },
          { upsert: true, new: true, session, runValidators: true },
        );
        await models.users.updateOne(
          { _id: req.user._id }, { $addToSet: { roles: 'tournament_organizer' } }, { session },
        );
        return created;
      });
      await rotateSession(req, req.user._id);
      recordActivity(models, {
        actorId: req.user._id, targetId: link.tournamentId,
        targetType: 'tournament', action: 'invite_redeemed',
      });
      res.json({ data: link });
    },

    // ── Matches (existing public endpoint) ───────────────────────────────────

    getMatches: async (req, res) => {
      const query = z.object({
        tournamentId: id.optional(),
        page: z.coerce.number().int().min(1).max(100000).default(1),
        limit: z.coerce.number().int().min(1).max(100).default(20),
      }).strict().parse(req.query);
      let tournamentIds;
      let publishedOnly = !req.user.roles.includes('tournament_organizer') && !isAdmin(req.user);
      if (isAdmin(req.user)) {
        tournamentIds = await models.tournaments.distinct('_id');
      } else if (req.user.roles.includes('tournament_organizer')) {
        tournamentIds = await models.tournament_organizers.find({
          userId: req.user._id, status: { $ne: 'revoked' },
        }).distinct('tournamentId');
      } else {
        tournamentIds = await models.tournaments.find({
          schedulePublishedAt: { $type: 'date' },
          status: { $in: publicStatuses },
        }).distinct('_id');
      }
      if (query.tournamentId) {
        if (!tournamentIds.some(value => String(value) === query.tournamentId)) {
          fail(404, 'NOT_FOUND', 'Tournament matches not found');
        }
        tournamentIds = [id.parse(query.tournamentId)];
      }
      const filter = {
        tournamentId: { $in: tournamentIds },
        scheduledAt: { $type: 'date' },
      };
      if (publishedOnly) filter.status = { $in: ['scheduled', 'live', 'completed', 'walkover'] };
      const [matches, total] = await Promise.all([
        models.matches.find(filter).sort({ scheduledAt: 1, _id: 1 })
          .skip((query.page - 1) * query.limit).limit(query.limit).lean(),
        models.matches.countDocuments(filter),
      ]);
      let data = matches;
      if (publishedOnly && matches.length) {
        const entryIds = [...new Set(matches.flatMap(match => match.registrationIds ?? []).map(String))];
        const entries = await models.tournament_registrations.find({ _id: { $in: entryIds } })
          .select('_id playerIds guests teamName').lean();
        const userIds = [...new Set(entries.flatMap(entry => entry.playerIds.map(String)))];
        const [users, courts, tournamentCourts] = await Promise.all([
          models.users.find({ _id: { $in: userIds } }).select('profile.firstName profile.lastName profile.suffix').lean(),
          models.courts.find({}).select('_id name').lean(),
          models.tournament_courts.find({ tournamentId: { $in: tournamentIds } }).select('_id courtListingId name').lean(),
        ]);
        const entryById = new Map(entries.map(entry => [String(entry._id), entry]));
        const usersById = new Map(users.map(user => [String(user._id), user]));
        const courtNames = new Map(courts.map(court => [String(court._id), court.name]));
        for (const court of tournamentCourts) courtNames.set(String(court.courtListingId ?? court._id), court.name);
        data = matches.map(match => ({
          sides: [match.entryA, match.entryB].map(entryId => {
            const entry = entryById.get(String(entryId));
            if (!entry) return 'TBD';
            const display = entryDisplayParts(entry, usersById);
            return {
              names: display.names,
              team: display.team,
              hasGuests: display.hasGuests,
            };
          }),
          court: courtNames.get(String(match.courtId)) ?? 'Court',
          scheduledAt: match.scheduledAt,
        }));
      }
      res.json({ data, meta: { page: query.page, limit: query.limit, total } });
    },
  };
}
