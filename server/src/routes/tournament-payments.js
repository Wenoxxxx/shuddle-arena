import { Router } from 'express';
import { respectLock } from '../middleware/edit-lock.js';
import multer from 'multer';
import { singleUpload } from '../middleware/single-upload.js';
import { roles } from '../middleware/require-role.js';
import { ApiError } from '../utils/http.js';
import { ALLOWED_DOCUMENT_MIMES } from '../services/documents.js';
import { createTournamentPaymentsController } from '../controllers/tournament-payments.js';

export function tournamentPaymentRouter(models, connection, config, auth) {
  const router = Router();
  const controller = createTournamentPaymentsController(models, connection, config);
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: config.DOCUMENT_MAX_BYTES ?? 5 * 1024 * 1024, files: 1 },
    fileFilter: (_req, file, callback) => {
      if (!ALLOWED_DOCUMENT_MIMES.has(file.mimetype)) {
        callback(new ApiError(422, 'UNSUPPORTED_FILE', 'Upload an image or PDF file'));
        return;
      }
      callback(null, true);
    },
  });

  // Players: payment details and submission (submitter only; partners are read-only)
  router.get('/entries/:id/payment', auth, roles('player'), controller.getEntryPayment);
  router.post('/entries/:id/payment', auth, roles('player'), singleUpload(upload, 'proof'), controller.postEntryPayment);

  // Managers: Payments page, review, decision, and audited proof links
  router.get('/organizer/payments', auth, roles('tournament_organizer'), controller.listOrganizerPayments);
  router.post('/organizer/payments/manual', auth, roles('tournament_organizer'), controller.recordManualOrganizerPayment);
  router.get('/organizer/payments/:paymentId', auth, roles('tournament_organizer'), controller.getOrganizerPayment);
  router.patch('/organizer/payments/:paymentId', auth, roles('tournament_organizer'), respectLock(models, 'payment', 'paymentId'), controller.patchOrganizerPayment);
  router.get('/organizer/payments/:paymentId/proof/url', auth, roles('tournament_organizer'), controller.getOrganizerPaymentProofUrl);
  router.get('/organizer/payments/:paymentId/proof/content', auth, roles('tournament_organizer'), controller.getOrganizerPaymentProofContent);

  // Any signed-in player: official players list, shown only from the tournament's chosen time
  router.get('/tournaments/:id/official-players', auth, controller.getOfficialPlayers);

  return router;
}
