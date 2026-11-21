import { Router } from 'express';
import { roles } from '../middleware/require-role.js';
import { validate } from '../middleware/validate.js';
import { verificationDecision } from '../validators/verification.js';
import { createAdminVerificationController } from '../controllers/admin-verifications.js';

/** Staff-run Tournament Player verification and change-request queues. */
export function verificationRouter(models, connection, config, auth) {
  const router = Router();
  const verifications = createAdminVerificationController(models, connection, config);
  const staff = [auth, roles('staff')];

  router.get('/verifications', staff, verifications.listVerifications);
  router.post('/verifications/:id/decision', staff, validate(verificationDecision), verifications.decideVerification);
  router.get('/verifications/:id/documents', staff, verifications.listVerificationDocuments);
  router.get('/verifications/:id/documents/:kind/url', staff, verifications.verificationDocumentUrl);
  router.get('/verifications/:id/documents/:docId/content', staff, verifications.verificationDocumentContent);
  router.get('/change-requests', staff, verifications.listChangeRequests);
  router.post('/change-requests/:id/decision', staff, validate(verificationDecision), verifications.decideChangeRequest);

  return router;
}
