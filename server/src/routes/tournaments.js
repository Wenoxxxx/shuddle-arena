import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../middleware/validate.js';
import { text } from '../validators/common.js';
import { roles } from '../middleware/require-role.js';
import { tournamentInput, transitions } from '../validators/tournaments.js';
import { createTournamentsController } from '../controllers/tournaments.js';

export function tournamentRouter(models, connection, auth, inviteLimit) {
  const router = Router();
  const controller = createTournamentsController(models, connection);
  router.get('/tournaments', controller.getTournaments);
  router.get('/tournaments/mine', auth, roles('tournament_organizer'), controller.getTournamentsMine);
  router.get('/tournaments/:id', controller.getTournamentsById);
  router.post('/tournaments', auth, roles('tournament_organizer'), validate(tournamentInput), controller.postTournaments);
  router.patch('/tournaments/:id', auth, roles('tournament_organizer'), validate(z.object({ name: text.max(255).optional(), description: text.optional(), rules: text.optional(), status: z.enum(Object.keys(transitions)).optional() }).strict()), controller.patchTournamentsById);
  router.get('/registrations', auth, controller.getRegistrations);
  router.get('/tournaments/:id/registrations', auth, roles('tournament_organizer'), controller.getTournamentsByIdRegistrations);
  router.post('/tournaments/:id/registrations', auth, roles('player', 'tournament_organizer'), validate(z.object({}).strict()), controller.postTournamentsByIdRegistrations);
  router.post('/organizer-requests', auth, roles('player'), validate(z.object({ message: text }).strict()), controller.postOrganizerRequests);
  router.get('/organizer-requests', auth, controller.getOrganizerRequests);
  router.patch('/organizer-requests/:id', auth, roles('staff'), validate(z.object({ status: z.enum(['approved', 'rejected']) }).strict()), controller.patchOrganizerRequestsById);
  router.post('/tournaments/:id/invites', auth, roles('tournament_organizer'), inviteLimit, validate(z.object({}).strict()), controller.postTournamentsByIdInvites);
  router.get('/tournaments/:id/invites', auth, roles('tournament_organizer'), controller.getTournamentsByIdInvites);
  router.patch('/tournaments/:id/invites/:inviteId/revoke', auth, roles('tournament_organizer'), validate(z.object({}).strict()), controller.revokeTournamentInvite);
  router.get('/tournaments/:id/organizers', auth, roles('tournament_organizer'), controller.getTournamentOrganizers);
  router.patch('/tournaments/:id/organizers/:userId/revoke', auth, roles('tournament_organizer'), validate(z.object({}).strict()), controller.revokeTournamentOrganizer);
  router.post('/invites/redeem', auth, roles('player'), inviteLimit, validate(z.object({ code: z.string().regex(/^\d{6}$/) }).strict()), controller.postInvitesRedeem);
  router.get('/matches', controller.getMatches);
  return router;
}
