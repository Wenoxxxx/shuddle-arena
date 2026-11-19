import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { validate } from '../middleware/validate.js';
import { roles } from '../middleware/require-role.js';
import { limit } from '../middleware/security.js';
import { ApiError } from '../utils/http.js';
import { id } from '../validators/common.js';
import { entryInput, partnerResponse, cancelInput, guestCheckInput } from '../validators/entries.js';
import { createEntriesController } from '../controllers/entries.js';
import { guestDocumentUrl, guestDocumentContent } from '../controllers/guest-documents.js';
import { ALLOWED_DOCUMENT_MIMES } from '../services/documents.js';

const guestDocKind = z.enum(['valid_id', 'guardian_id', 'birth_certificate']);

export function entryRouter(models, connection, config, auth, searchLimit = limit(60000, 30)) {
  const router = Router();
  const controller = createEntriesController(models, connection, config);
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

  router.get('/entries/mine', auth, roles('player'), controller.myEntries);
  router.post('/tournaments/:id/entries', auth, roles('player'), validate(entryInput), controller.createEntry);
  router.patch('/entries/:id/partner', auth, roles('player'), validate(partnerResponse), controller.respondPartner);
  router.patch('/entries/:id/invite', auth, roles('player'), validate(partnerResponse), controller.respondInvite);
  router.patch('/entries/:id/cancel', auth, roles('player'), validate(cancelInput), controller.cancelEntry);
  router.patch('/entries/:id/archive', auth, roles('player'), validate(z.object({}).strict()), controller.archiveEntry);
  router.get('/players/partner-search', auth, roles('player'), searchLimit, controller.partnerSearch);
  router.post('/tournaments/:id/guests/check', auth, roles('player'), searchLimit, validate(guestCheckInput), controller.guestCheck);
  router.get('/entries/:id/guests/documents', auth, roles('player'), controller.listGuestDocuments);
  router.post('/entries/:id/guests/:index/documents/:kind', auth, roles('player'), (req, _res, next) => {
    req.params.kind = guestDocKind.parse(req.params.kind);
    next();
  }, upload.single('file'), controller.uploadGuestDocument);

  return router;
}

export function guestDocumentRouter(models, connection, config, auth) {
  const router = Router();
  router.get('/guest-documents/:docId/url', auth, async (req, res) => {
    res.json({ data: await guestDocumentUrl({ models, config, viewer: req.user, documentId: id.parse(req.params.docId) }) });
  });
  router.get('/guest-documents/:docId/content', auth, async (req, res) => {
    await guestDocumentContent({ models, connection, config, viewer: req.user, documentId: id.parse(req.params.docId), token: req.query.token, res });
  });
  return router;
}
