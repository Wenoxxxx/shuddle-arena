import { Router } from 'express';
import { respectLock } from '../middleware/edit-lock.js';
import multer from 'multer';
import { singleUpload } from '../middleware/single-upload.js';
import { roles } from '../middleware/require-role.js';
import { validate } from '../middleware/validate.js';
import { ApiError } from '../utils/http.js';
import { ALLOWED_DOCUMENT_MIMES } from '../services/documents.js';
import { createWithdrawalsController } from '../controllers/withdrawals.js';
import {
  cancelTournamentInput, confirmInput, lateEntryInput, organizerCancelInput, postponeInput, refundListQuery,
  reopenRegistrationInput, requestDecisionInput, withdrawInput, withdrawalListQuery,
} from '../validators/withdrawals.js';

const query = schema => (req, _res, next) => { req.queryInput = schema.parse(req.query); next(); };

export function withdrawalRouter(models, connection, config, auth) {
  const router = Router();
  const controller = createWithdrawalsController(models, connection, config);
  const player = [auth, roles('player')];
  const manager = [auth, roles('tournament_organizer')];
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

  // Players: withdraw an entry (submitter only) or request withdrawal after the cutoff.
  router.get('/entries/:id/withdrawal', ...player, controller.info);
  router.post('/entries/:id/withdraw', ...player, validate(withdrawInput), controller.withdraw);

  // Managers: requests, walkover confirmation, late entries, tournament postpone/cancel.
  router.get('/organizer/withdrawals', ...manager, query(withdrawalListQuery), controller.list);
  router.patch('/organizer/withdrawals/:id/request', ...manager, validate(requestDecisionInput), respectLock(models, 'registration'), controller.decideRequest);
  router.post('/organizer/withdrawals/:id/walkovers', ...manager, validate(confirmInput), controller.confirmWalkovers);
  router.post('/organizer/registrations/:id/late-entry', ...manager, validate(lateEntryInput), respectLock(models, 'registration'), controller.lateEntry);
  router.post('/organizer/registrations/:id/cancel', ...manager, validate(organizerCancelInput), respectLock(models, 'registration'), controller.organizerCancel);
  router.post('/tournaments/:id/postpone', ...manager, validate(postponeInput), controller.postpone);
  router.post('/tournaments/:id/cancel', ...manager, validate(cancelTournamentInput), controller.cancel);
  router.post('/tournaments/:id/reopen-registration', ...manager, validate(reopenRegistrationInput), controller.reopenRegistration);

  // Managers: manual refunds queue with private proofs.
  router.get('/organizer/refunds', ...manager, query(refundListQuery), controller.refunds);
  router.get('/organizer/refunds/:refundId', ...manager, controller.refund);
  router.patch('/organizer/refunds/:refundId', ...manager, respectLock(models, 'tournament_refund', 'refundId'), singleUpload(upload, 'proof'), controller.decideRefund);
  router.get('/organizer/refunds/:refundId/proof/url', ...manager, controller.refundProofUrl);
  router.get('/organizer/refunds/:refundId/proof/content', ...manager, controller.refundProofContent);
  return router;
}
