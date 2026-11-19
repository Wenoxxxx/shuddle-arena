import { Router } from 'express';
import multer from 'multer';
import { validate } from '../middleware/validate.js';
import { id } from '../validators/common.js';
import { profileUpdate, documentKind } from '../validators/profile.js';
import { verificationSubmit, changeRequestSubmit } from '../validators/verification.js';
import { recoverySubmit } from '../validators/recovery.js';
import { ApiError } from '../utils/http.js';
import { createProfileController } from '../controllers/profile.js';
import { createVerificationController } from '../controllers/verification.js';
import { createRecoveryController } from '../controllers/recovery.js';
import { pictureRouter } from './profile-pictures.js';
import { ALLOWED_DOCUMENT_MIMES as ALLOWED_MIMES } from '../services/documents.js';

export function profileRouter(models, connection, config, auth) {
  const router = Router();
  router.use(pictureRouter(models, connection, config, auth));
  const controller = createProfileController(models, connection, config);
  const verification = createVerificationController(models);
  const recovery = createRecoveryController(models, connection, config);
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: config.DOCUMENT_MAX_BYTES ?? 5 * 1024 * 1024, files: 1 },
    fileFilter: (_req, file, callback) => {
      if (!ALLOWED_MIMES.has(file.mimetype)) {
        callback(new ApiError(422, 'UNSUPPORTED_FILE', 'Upload an image or PDF file'));
        return;
      }
      callback(null, true);
    },
  });
  const validKind = (req, _res, next) => {
    req.params.kind = documentKind.parse(req.params.kind);
    next();
  };

  router.get('/profile', auth, controller.getProfile);
  router.patch('/profile', auth, validate(profileUpdate), controller.patchProfile);
  router.get('/profile/teams', auth, controller.listTeams);

  router.get('/profile/address/regions', auth, controller.addressRegions);
  router.get('/profile/address/provinces', auth, controller.addressProvinces);
  router.get('/profile/address/cities', auth, controller.addressCities);
  router.get('/profile/address/barangays', auth, controller.addressBarangays);

  router.get('/profile/documents', auth, controller.listDocuments);
  router.post('/profile/documents/:kind', auth, validKind, upload.single('file'), controller.uploadDocument);
  router.get('/profile/documents/:kind/url', auth, validKind, controller.documentUrl);
  router.get('/profile/documents/:id/content', auth, (req, _res, next) => {
    req.params.id = id.parse(req.params.id);
    next();
  }, controller.documentContent);

  router.get('/profile/verification', auth, verification.getVerification);
  router.post('/profile/verification', auth, validate(verificationSubmit), verification.submitVerification);
  router.get('/profile/verification/change-requests', auth, verification.listMyChangeRequests);
  router.post('/profile/verification/change-requests', auth, validate(changeRequestSubmit), verification.submitChangeRequest);
  router.get('/profile/recovery', auth, recovery.myRecoveryRequests);
  router.post('/profile/recovery', auth, upload.single('file'), validate(recoverySubmit), recovery.submitRecovery);
  router.get('/profile/recovery/:id/id/url', auth, recovery.recoveryIdUrl);
  router.get('/profile/recovery/:id/id/content', auth, (req, _res, next) => {
    req.params.id = id.parse(req.params.id);
    next();
  }, recovery.recoveryIdContent);

  return router;
}
