import { Router } from 'express';
import multer from 'multer';
import { validate } from '../middleware/validate.js';
import { id } from '../validators/common.js';
import { profileUpdate, documentKind, managedPlayerInput, managedPlayerPatch } from '../validators/profile.js';
import { ApiError } from '../utils/http.js';
import { createProfileController } from '../controllers/profile.js';
import { pictureRouter } from './profile-pictures.js';
import { ALLOWED_DOCUMENT_MIMES as ALLOWED_MIMES } from '../services/documents.js';

export function profileRouter(models, connection, config, auth) {
  const router = Router();
  router.use(pictureRouter(models, connection, config, auth));
  const controller = createProfileController(models, connection, config);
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

  // Managed players: representative-owned profiles without a login.
  router.get('/profile/players', auth, controller.listManagedPlayers);
  router.post('/profile/players', auth, validate(managedPlayerInput), controller.createManagedPlayer);
  router.patch('/profile/players/:playerId', auth, validate(managedPlayerPatch), controller.updateManagedPlayer);
  router.delete('/profile/players/:playerId', auth, controller.deleteManagedPlayer);
  router.get('/profile/players/:playerId/documents', auth, controller.listManagedPlayerDocuments);
  router.post('/profile/players/:playerId/documents/:kind', auth, validKind, upload.single('file'), controller.uploadManagedPlayerDocument);
  router.get('/profile/players/:playerId/documents/:kind/url', auth, validKind, controller.managedPlayerDocumentUrl);
  router.get('/profile/players/:playerId/documents/:id/content', auth, (req, _res, next) => {
    req.params.id = id.parse(req.params.id);
    next();
  }, controller.managedPlayerDocumentContent);

  router.get('/profile/documents', auth, controller.listDocuments);
  router.post('/profile/documents/:kind', auth, validKind, upload.single('file'), controller.uploadDocument);
  router.get('/profile/documents/:kind/url', auth, validKind, controller.documentUrl);
  router.get('/profile/documents/:id/content', auth, (req, _res, next) => {
    req.params.id = id.parse(req.params.id);
    next();
  }, controller.documentContent);

  return router;
}
