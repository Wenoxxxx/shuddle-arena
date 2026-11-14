import { randomInt } from 'node:crypto';
import { z } from 'zod';
import { fail, isAdmin, list, get, sameId } from '../utils/http.js';
import { id, text } from '../validators/common.js';
import { tournamentAccess } from '../middleware/authorization.js';
import { rotateSession } from '../services/auth.js';
import { recordActivity } from '../services/activity.js';
import { publicStatuses, transitions, publishRequiredFields } from '../validators/tournaments.js';

/** Throw 422 if any publish-required field is missing on the (possibly merged) object. */
function assertPublishReady(tournament) {
  for (const field of publishRequiredFields) {
    if (!tournament[field]) {
      fail(422, 'VALIDATION_ERROR', `Field '${field}' is required before publishing`);
    }
  }
}

/** Request handlers for tournaments; dependencies are injected for testing. */
export function createTournamentsController(models, connection) {
  return {

    // ── Public / player ───────────────────────────────────────────────────────

    getTournaments: async (req, res) => {
      const { status, venue, type, page, limit } = z.object({
        status: z.enum([...publicStatuses]).optional(),
        venue:  z.string().trim().max(200).optional(),
        type:   z.enum(['singles', 'doubles']).optional(),
        page:   z.coerce.number().int().min(1).max(100000).default(1),
        limit:  z.coerce.number().int().min(1).max(100).default(20),
      }).parse(req.query);

      const filter = { status: { $in: status ? [status] : publicStatuses } };
      if (venue) filter.venue = { $regex: venue, $options: 'i' };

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
      await list(models.tournaments, isAdmin(req.user) ? {} : { _id: { $in: ids } }, req, res);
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

      const categories = await models.tournament_categories.find({ tournamentId }).lean();
      res.json({ data: { ...tournament, categories } });
    },

    // ── Organizer: tournament CRUD ────────────────────────────────────────────

    postTournaments: async (req, res) => {
      const tournament = await connection.transaction(async session => {
        const [created] = await models.tournaments.create(
          [{ ...req.input, organizerId: req.user._id, status: 'draft' }],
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

      // Status transition validation
      if (nextStatus) {
        if (!transitions[tournament.status].includes(nextStatus)) {
          fail(409, 'CONFLICT', `Cannot transition from '${tournament.status}' to '${nextStatus}'`);
        }
        if (nextStatus === 'open') {
          // Merge pending edits into current state for publish check
          assertPublishReady({ ...tournament.toObject(), ...fields });
        }
      }

      // Field edits only allowed on draft tournaments
      if (Object.keys(fields).length > 0 && tournament.status !== 'draft') {
        fail(409, 'CONFLICT', 'Only draft tournaments can have their details edited');
      }

      const $set = { ...(tournament.status === 'draft' ? fields : {}), ...(nextStatus ? { status: nextStatus } : {}) };
      const updated = await models.tournaments.findOneAndUpdate(
        { _id: tournament._id, status: tournament.status },
        { $set },
        { new: true, runValidators: true },
      );
      if (!updated) fail(409, 'CONFLICT', 'Tournament changed; reload and retry');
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

    // ── Organizer: categories ─────────────────────────────────────────────────

    listCategories: async (req, res) => {
      const tournamentId = id.parse(req.params.id);
      const isPublic = await models.tournaments.exists({ _id: tournamentId, status: { $in: publicStatuses } });
      if (!isPublic) {
        // Must be an organizer of this tournament to list its categories in draft
        await tournamentAccess(models, req.user, tournamentId);
      }
      const categories = await models.tournament_categories.find({ tournamentId }).lean();
      res.json({ data: categories });
    },

    createCategory: async (req, res) => {
      const tournamentId = id.parse(req.params.id);
      const tournament = await tournamentAccess(models, req.user, tournamentId);
      if (tournament.status !== 'draft') {
        fail(409, 'CONFLICT', 'Categories can only be added to draft tournaments');
      }
      const category = await models.tournament_categories.create({ ...req.input, tournamentId });
      res.status(201).json({ data: category });
    },

    updateCategory: async (req, res) => {
      const tournamentId = id.parse(req.params.id);
      const tournament = await tournamentAccess(models, req.user, tournamentId);
      if (tournament.status !== 'draft') fail(409, 'CONFLICT', 'Only draft tournament categories can be edited');
      const category = await models.tournament_categories.findOneAndUpdate(
        { _id: id.parse(req.params.catId), tournamentId },
        { $set: req.input },
        { new: true, runValidators: true },
      );
      if (!category) fail(404, 'NOT_FOUND', 'Category not found');
      res.json({ data: category });
    },

    deleteCategory: async (req, res) => {
      const tournamentId = id.parse(req.params.id);
      const tournament = await tournamentAccess(models, req.user, tournamentId);
      if (tournament.status !== 'draft') fail(409, 'CONFLICT', 'Only draft tournament categories can be deleted');
      const result = await models.tournament_categories.deleteOne({
        _id: id.parse(req.params.catId), tournamentId,
      });
      if (!result.deletedCount) fail(404, 'NOT_FOUND', 'Category not found');
      res.status(204).end();
    },

    // ── Organizer: co-manager direct add ─────────────────────────────────────

    addCoManager: async (req, res) => {
      const tournamentId = id.parse(req.params.id);
      await tournamentAccess(models, req.user, tournamentId, true); // main only
      const targetId = id.parse(req.input.userId);
      if (sameId(req.user._id, targetId)) fail(409, 'CONFLICT', 'You are already the main organizer');
      const target = await models.users.findOne({ _id: targetId, status: 'active', roles: 'player' }).lean();
      if (!target) fail(404, 'NOT_FOUND', 'Active player account not found');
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
      const regex = { $regex: q, $options: 'i' };
      const users = await models.users.find({
        status: 'active', roles: 'player',
        $or: [{ 'profile.firstName': regex }, { 'profile.lastName': regex }, { email: regex }],
      }).select('email profile roles').limit(20).lean();
      res.json({ data: users });
    },

    // ── Registrations (existing; entry form is a future slice) ───────────────

    getRegistrations: (req, res) =>
      list(models.tournament_registrations, { playerIds: req.user._id }, req, res),

    getTournamentsByIdRegistrations: async (req, res) => {
      await tournamentAccess(models, req.user, req.params.id);
      await list(models.tournament_registrations, { tournamentId: req.params.id }, req, res);
    },

    postTournamentsByIdRegistrations: (_req, res) => {
      res.status(501).json({ error: { code: 'NOT_IMPLEMENTED', message: 'Entry form is in a future slice' } });
    },

    // ── Organizer role requests (existing) ───────────────────────────────────

    postOrganizerRequests: async (req, res) => {
      const request = await connection.transaction(async session => {
        await models.users.updateOne({ _id: req.user._id }, { $inc: { requestRevision: 1 } }, { session });
        if (await models.organizer_requests.exists({ playerId: req.user._id, status: 'pending' }).session(session)) {
          fail(409, 'CONFLICT', 'A request is already pending');
        }
        const [created] = await models.organizer_requests.create(
          [{ playerId: req.user._id, message: req.input.message, status: 'pending' }],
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

    getOrganizerRequests: (req, res) =>
      list(
        models.organizer_requests,
        req.user.roles.includes('staff') || isAdmin(req.user) ? {} : { playerId: req.user._id },
        req, res,
      ),

    patchOrganizerRequestsById: async (req, res) => {
      const request = await connection.transaction(async session => {
        const resolved = await models.organizer_requests.findOneAndUpdate(
          { _id: id.parse(req.params.id), status: 'pending' },
          { $set: { status: req.input.status, reviewedBy: req.user._id, resolvedAt: new Date() } },
          { new: true, session },
        );
        if (!resolved) fail(409, 'CONFLICT', 'Request is missing or already resolved');
        if (resolved.status === 'approved') {
          await models.users.updateOne(
            { _id: resolved.playerId }, { $addToSet: { roles: 'tournament_organizer' } }, { session },
          );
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
      const filter = { status: { $in: publicStatuses } };
      if (req.query.tournamentId) filter._id = id.parse(req.query.tournamentId);
      const tournaments = await models.tournaments.find(filter).distinct('_id');
      await list(models.matches, { tournamentId: { $in: tournaments } }, req, res);
    },
  };
}
