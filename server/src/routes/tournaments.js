import { Router } from 'express';
import { respectLock } from '../middleware/edit-lock.js';
import multer from 'multer';
import { singleUpload } from '../middleware/single-upload.js';
import { z } from 'zod';
import { validate } from '../middleware/validate.js';
import { text } from '../validators/common.js';
import { ApiError } from '../utils/http.js';
import { ALLOWED_TOURNAMENT_IMAGE_MIMES, TOURNAMENT_IMAGE_LIMIT } from '../services/tournament-media.js';
import { roles } from '../middleware/require-role.js';
import { tournamentInput, tournamentPatch, categoryInput, categoryPatch, registrationDecision, sports } from '../validators/tournaments.js';
import { guestPatchInput } from '../validators/entries.js';
import { createTournamentsController } from '../controllers/tournaments.js';

export function tournamentRouter(models, connection, config, auth, inviteLimit) {
  const router = Router();
  const c = createTournamentsController(models, connection, config);

  // ── Public tournament list (requires sign-in per FR: everything requires sign-in) ──
  router.get('/tournaments', auth, c.getTournaments);
  // Organizer's own tournaments (includes drafts)
  router.get('/tournaments/mine', auth, roles('tournament_organizer'), c.getTournamentsMine);
  // One current tournament per organizer; ?tournament=<id> accepts a managed deep link.
  router.get('/organizer/current-tournament', auth, roles('tournament_organizer'), c.getCurrentTournament);
  router.patch('/organizer/current-tournament', auth, roles('tournament_organizer'),
    validate(z.object({ tournamentId: text }).strict()), c.patchCurrentTournament);
  router.patch('/organizer/sport', auth, roles('tournament_organizer'),
    validate(z.object({ sport: z.enum(sports) }).strict()), c.patchOrganizerSport);
  // Tournament detail (organizer sees own drafts; others see only public statuses)
  router.get('/tournaments/:id', auth, c.getTournamentsById);

  // Organizer CRUD
  router.post('/tournaments', auth, roles('tournament_organizer'), validate(tournamentInput), c.postTournaments);
  router.patch('/tournaments/:id', auth, roles('tournament_organizer'), validate(tournamentPatch), respectLock(models, 'tournament'), c.patchTournamentsById);
  router.delete('/tournaments/:id', auth, roles('tournament_organizer'), respectLock(models, 'tournament'), c.deleteTournamentById);
  router.patch('/tournaments/:id/archive', auth, roles('tournament_organizer'),
    validate(z.object({ archived: z.boolean() }).strict()), c.patchTournamentArchive);

  // Tournament images: uploaded files, not pasted URLs
  const imageUpload = field => singleUpload(multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: TOURNAMENT_IMAGE_LIMIT, files: 1 },
    fileFilter: (_req, file, callback) => {
      if (!ALLOWED_TOURNAMENT_IMAGE_MIMES.has(file.mimetype)) {
        callback(new ApiError(422, 'INVALID_IMAGE', 'Choose a JPG, PNG or WebP image'));
        return;
      }
      callback(null, true);
    },
  }), field);
  router.post('/tournaments/:id/poster', auth, roles('tournament_organizer'), imageUpload('poster'), c.postTournamentPoster);
  router.get('/tournaments/:id/poster/content', auth, c.getTournamentPosterContent);
  router.post('/tournaments/:id/payment-qr', auth, roles('tournament_organizer'), imageUpload('qr'), c.postTournamentPaymentQr);
  router.get('/tournaments/:id/payment-qr/content', auth, c.getTournamentPaymentQrContent);

  // Categories
  router.get('/tournaments/:id/categories', auth, c.listCategories);
  router.post('/tournaments/:id/categories', auth, roles('tournament_organizer'), validate(categoryInput), c.createCategory);
  router.patch('/tournaments/:id/categories/:catId', auth, roles('tournament_organizer'), validate(categoryPatch), respectLock(models, 'category', 'catId'), c.updateCategory);
  router.delete('/tournaments/:id/categories/:catId', auth, roles('tournament_organizer'), respectLock(models, 'category', 'catId'), c.deleteCategory);
  router.patch('/tournaments/:id/categories/:catId/cancel', auth, roles('tournament_organizer'),
    validate(z.object({ reason: text.max(500), confirm: z.boolean().optional() }).strict()),
    respectLock(models, 'category', 'catId'), c.cancelCategory);

  // Co-managers
  router.get('/tournaments/:id/organizers', auth, roles('tournament_organizer'), c.getTournamentOrganizers);
  router.post('/tournaments/:id/co-managers', auth, roles('tournament_organizer'),
    validate(z.object({ userId: text }).strict()), c.addCoManager);
  router.patch('/tournaments/:id/organizers/:userId/revoke', auth, roles('tournament_organizer'),
    validate(z.object({}).strict()), c.revokeTournamentOrganizer);

  // Invite codes
  router.post('/tournaments/:id/invites', auth, roles('tournament_organizer'), inviteLimit,
    validate(z.object({}).strict()), c.postTournamentsByIdInvites);
  router.get('/tournaments/:id/invites', auth, roles('tournament_organizer'), c.getTournamentsByIdInvites);
  router.patch('/tournaments/:id/invites/:inviteId/revoke', auth, roles('tournament_organizer'),
    validate(z.object({}).strict()), c.revokeTournamentInvite);

  // Registrations (entry form is a future slice)
  router.get('/organizer/registrations', auth, roles('tournament_organizer'), c.getOrganizerRegistrations);
  router.get('/organizer/registrations/:id', auth, roles('tournament_organizer'), c.getOrganizerRegistration);
  router.patch('/organizer/registrations/:id/archive', auth, roles('tournament_organizer'),
    validate(z.object({}).strict()), respectLock(models, 'registration'), c.archiveOrganizerRegistration);
  router.patch('/organizer/registrations/:id', auth, roles('tournament_organizer'),
    validate(registrationDecision), respectLock(models, 'registration'), c.decideOrganizerRegistration);
  router.patch('/organizer/registrations/:id/guests/:index', auth, roles('tournament_organizer'),
    validate(guestPatchInput), respectLock(models, 'registration'), c.patchOrganizerRegistrationGuest);
  router.get('/organizer/registrations/:id/documents/:documentId/url', auth, roles('tournament_organizer'),
    c.getOrganizerRegistrationDocumentUrl);
  router.get('/organizer/registrations/:id/documents/:documentId/content', auth, roles('tournament_organizer'),
    c.getOrganizerRegistrationDocumentContent);
  router.get('/registrations', auth, c.getRegistrations);
  router.get('/tournaments/:id/registrations', auth, roles('tournament_organizer'), c.getTournamentsByIdRegistrations);
  router.post('/tournaments/:id/registrations', auth, roles('player', 'tournament_organizer'),
    validate(z.object({}).strict()), c.postTournamentsByIdRegistrations);

  // Organizer role requests
  router.post('/organizer-requests', auth, roles('player'),
    validate(z.object({ message: text, sport: z.enum(sports).default('badminton') }).strict()), c.postOrganizerRequests);
  router.get('/organizer-requests', auth, c.getOrganizerRequests);
  router.patch('/organizer-requests/:id', auth, roles('staff'),
    validate(z.object({ status: z.enum(['approved', 'rejected']), reason: text.max(500).optional() }).strict()), respectLock(models, 'organizer_request'), c.patchOrganizerRequestsById);

  // Invite redeem
  router.post('/invites/redeem', auth, roles('player'), inviteLimit,
    validate(z.object({ code: z.string().regex(/^\d{6}$/) }).strict()), c.postInvitesRedeem);

  // Matches (public endpoint)
  router.get('/matches', auth, roles('player', 'tournament_organizer', 'superadmin'), c.getMatches);

  // User search (for co-manager lookup)
  router.get('/users/search', auth, roles('tournament_organizer'), c.searchUsers);

  return router;
}
