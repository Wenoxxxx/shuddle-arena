import { randomInt } from 'node:crypto';
import { fail, isAdmin, list, sameId } from '../utils/http.js';
import { id } from '../validators/common.js';
import { tournamentAccess } from '../middleware/authorization.js';
import { rotateSession } from '../services/auth.js';
import { recordActivity } from '../services/activity.js';
import { publicStatuses, transitions } from '../validators/tournaments.js';

function validateTransitionTiming(tournament, nextStatus, now = new Date()) {
  if (nextStatus === 'registration_open' && (now < tournament.registration.opensAt || now >= tournament.registration.closesAt)) {
    fail(409, 'CONFLICT', 'Registration cannot open outside its configured window');
  }
  if (nextStatus === 'in_progress' && (!tournament.startsAt || now < tournament.startsAt || now < tournament.registration.closesAt)) {
    fail(409, 'CONFLICT', 'Tournament cannot start before its scheduled start and registration close');
  }
  if (nextStatus === 'completed' && (!tournament.endsAt || now < tournament.endsAt)) {
    fail(409, 'CONFLICT', 'Tournament cannot complete before its scheduled end');
  }
}

/** Request handlers for tournaments; dependencies are injected for testing. */
export function createTournamentsController(models, connection) {

  return {
    getTournaments: (req, res) => list(models.tournaments, { status: { $in: publicStatuses } }, req, res),
    getTournamentsMine: async (req, res) => {
      const ids = await models.tournament_organizers.find({ userId: req.user._id, status: { $ne: 'revoked' } }).distinct('tournamentId');
      await list(models.tournaments, isAdmin(req.user) ? {} : { _id: { $in: ids } }, req, res);
    },
    getTournamentsById: async (req, res) => {
      const tournament = await models.tournaments.findOne({ _id: id.parse(req.params.id), status: { $in: publicStatuses } });
      if (!tournament) fail(404, 'NOT_FOUND', 'Tournament not found');
      res.json({ data: tournament });
    },
    postTournaments: async (req, res) => {
      const tournament = await connection.transaction(async session => {
        const [created] = await models.tournaments.create([{ ...req.input, organizerId: req.user._id, status: 'draft', bracketType: 'single_elimination' }], { session });
        await models.tournament_organizers.create([{ tournamentId: created._id, userId: req.user._id, role: 'main', status: 'active' }], { session });
        return created;
      });
      res.status(201).json({ data: tournament });
      recordActivity(models, { actorId: req.user._id, targetId: tournament._id, targetType: 'tournament', action: 'tournament_created', reason: tournament.name });
    },
    patchTournamentsById: async (req, res) => {
      const tournament = await tournamentAccess(models, req.user, req.params.id);
      if (req.input.status && !transitions[tournament.status].includes(req.input.status)) fail(409, 'CONFLICT', 'Invalid tournament status transition');
      if (req.input.status) validateTransitionTiming(tournament, req.input.status);
      const updated = await models.tournaments.findOneAndUpdate({ _id: tournament._id, status: tournament.status }, { $set: req.input }, { new: true, runValidators: true });
      if (!updated) fail(409, 'CONFLICT', 'Tournament changed; reload and retry');
      recordActivity(models, { actorId: req.user._id, targetId: updated._id, targetType: 'tournament', action: 'tournament_updated' });
      res.json({ data: updated });
    },
    getRegistrations: (req, res) => list(models.tournament_registrations, { playerIds: req.user._id }, req, res),
    getTournamentsByIdRegistrations: async (req, res) => {
      await tournamentAccess(models, req.user, req.params.id);
      await list(models.tournament_registrations, { tournamentId: req.params.id }, req, res);
    },
    postTournamentsByIdRegistrations: async (req, res) => {
      const tournamentId = id.parse(req.params.id);
      const registration = await connection.transaction(async session => {
        const tournament = await models.tournaments.findOneAndUpdate({ _id: tournamentId, status: 'registration_open' }, { $inc: { registrationRevision: 1 } }, { session, new: true });
        if (!tournament || tournament.registration.opensAt > new Date() || tournament.registration.closesAt <= new Date()) fail(409, 'CONFLICT', 'Registration is closed');
        if (tournament.format !== 'singles') fail(422, 'VALIDATION_ERROR', 'This endpoint currently supports singles registration only');
        if (await models.tournament_registrations.exists({ tournamentId, playerIds: req.user._id, status: { $ne: 'withdrawn' } }).session(session)) fail(409, 'CONFLICT', 'Already registered');
        const count = await models.tournament_registrations.countDocuments({ tournamentId, status: { $in: ['pending', 'confirmed'] } }).session(session);
        if (tournament.registration.capacity && count >= tournament.registration.capacity) fail(409, 'CONFLICT', 'Tournament is full');
        const [created] = await models.tournament_registrations.create([{
          tournamentId, playerIds: [req.user._id], registeredBy: req.user._id,
          amount: Math.round(tournament.registration.fee * 100) / 100, currency: 'PHP',
          status: 'pending', paymentStatus: 'unpaid',
        }], { session });
        return created;
      });
      recordActivity(models, { actorId: req.user._id, targetId: registration._id, targetType: 'registration', action: 'tournament_registered' });
      res.status(201).json({ data: registration });
    },
    postOrganizerRequests: async (req, res) => {
      const request = await connection.transaction(async session => {
        await models.users.updateOne({ _id: req.user._id }, { $inc: { requestRevision: 1 } }, { session });
        if (await models.organizer_requests.exists({ playerId: req.user._id, status: 'pending' }).session(session)) fail(409, 'CONFLICT', 'A request is already pending');
        const [created] = await models.organizer_requests.create([{ playerId: req.user._id, message: req.input.message, status: 'pending' }], { session });
        return created;
      });
      recordActivity(models, { actorId: req.user._id, targetId: request._id, targetType: 'user', action: 'organizer_requested' });
      res.status(201).json({ data: request });
    },
    getOrganizerRequests: (req, res) => list(models.organizer_requests, req.user.roles.includes('staff') || isAdmin(req.user) ? {} : { playerId: req.user._id }, req, res),
    patchOrganizerRequestsById: async (req, res) => {
      const request = await connection.transaction(async session => {
        const resolved = await models.organizer_requests.findOneAndUpdate({ _id: id.parse(req.params.id), status: 'pending' }, { $set: { status: req.input.status, reviewedBy: req.user._id, resolvedAt: new Date() } }, { new: true, session });
        if (!resolved) fail(409, 'CONFLICT', 'Request is missing or already resolved');
        if (resolved.status === 'approved') await models.users.updateOne({ _id: resolved.playerId }, { $addToSet: { roles: 'tournament_organizer' } }, { session });
        return resolved;
      });
      recordActivity(models, { actorId: req.user._id, targetId: request._id, targetType: 'user', action: `organizer_${request.status}`, reason: `Organizer request ${request.status}` });
      res.json({ data: request });
    },
    postTournamentsByIdInvites: async (req, res) => {
      await tournamentAccess(models, req.user, req.params.id, true);
      // The unique index handles rare collisions; callers may retry a 409.
      const invite = await models.organizer_invites.create({ tournamentId: req.params.id, createdBy: req.user._id, code: String(randomInt(100000, 1000000)), status: 'active', expiresAt: new Date(Date.now() + 86400000) });
      recordActivity(models, { actorId: req.user._id, targetId: invite.tournamentId, targetType: 'tournament', action: 'invite_issued' });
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
        { $set: { status: 'revoked', revokedBy: req.user._id, revokedAt: new Date() } }, { new: true });
      if (!invite) fail(409, 'CONFLICT', 'Invitation missing or no longer active');
      recordActivity(models, { actorId: req.user._id, targetId: invite.tournamentId, targetType: 'tournament', action: 'invite_revoked' });
      res.json({ data: { id: invite._id, status: invite.status } });
    },
    getTournamentOrganizers: async (req, res) => {
      await tournamentAccess(models, req.user, req.params.id, true);
      await list(models.tournament_organizers, { tournamentId: id.parse(req.params.id) }, req, res);
    },
    revokeTournamentOrganizer: async (req, res) => {
      const tournamentId = id.parse(req.params.id);
      await tournamentAccess(models, req.user, tournamentId, true);
      if (sameId(req.user._id, req.params.userId)) fail(409, 'CONFLICT', 'Cannot remove yourself');
      const link = await models.tournament_organizers.findOneAndUpdate(
        { tournamentId, userId: id.parse(req.params.userId), role: 'co', status: { $ne: 'revoked' } },
        { $set: { status: 'revoked', revokedBy: req.user._id, revokedAt: new Date() } }, { new: true });
      if (!link) fail(409, 'CONFLICT', 'Active co-organizer assignment not found');
      recordActivity(models, { actorId: req.user._id, targetId: link.userId, targetType: 'user', action: 'organizer_revoked' });
      res.json({ data: link });
    },
    postInvitesRedeem: async (req, res) => {
      const link = await connection.transaction(async session => {
        const invite = await models.organizer_invites.findOneAndUpdate({ code: req.input.code, status: 'active', expiresAt: { $gt: new Date() } }, { $set: { status: 'redeemed', redeemedBy: req.user._id, redeemedAt: new Date() } }, { new: true, session });
        if (!invite) fail(409, 'CONFLICT', 'Code is invalid, expired, or already redeemed');
        if (await models.tournament_organizers.exists({ tournamentId: invite.tournamentId, userId: req.user._id, status: { $ne: 'revoked' } }).session(session)) fail(409, 'CONFLICT', 'You already organize this tournament');
        const created = await models.tournament_organizers.findOneAndUpdate(
          { tournamentId: invite.tournamentId, userId: req.user._id },
          { $set: { role: 'co', status: 'active', invitedBy: invite.createdBy }, $unset: { revokedAt: 1, revokedBy: 1 }, $setOnInsert: { createdAt: new Date() } },
          { upsert: true, new: true, session, runValidators: true });
        await models.users.updateOne({ _id: req.user._id }, { $addToSet: { roles: 'tournament_organizer' } }, { session });
        return created;
      });
      await rotateSession(req, req.user._id);
      recordActivity(models, { actorId: req.user._id, targetId: link.tournamentId, targetType: 'tournament', action: 'invite_redeemed' });
      res.json({ data: link });
    },
    getMatches: async (req, res) => {
      const filter = { status: { $in: publicStatuses } };
      if (req.query.tournamentId) filter._id = id.parse(req.query.tournamentId);
      const tournaments = await models.tournaments.find(filter).distinct('_id');
      await list(models.matches, { tournamentId: { $in: tournaments } }, req, res);
    }
  };
}
