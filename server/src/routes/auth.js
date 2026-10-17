import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../middleware/validate.js';
import { fail } from '../utils/http.js';
import { text } from '../validators/common.js';
import { email, password } from '../validators/auth.js';
import { createAuthController } from '../controllers/auth.js';

export async function authRouter(models, config, requireAuth, authLimit) {
  const router = Router();
  const controller = await createAuthController(models, config);

  router.get('/google', controller.startGoogle);
  router.get('/google/callback', controller.finishGoogle);
  router.get('/google/pending', controller.getPendingGoogle);
  router.post('/google/complete', authLimit, validate(z.object({ role: z.enum(['player', 'court_owner']) }).strict()), controller.completeGoogle);

  router.post('/signup', authLimit, (req, _res, next) => {
    if (req.body?.role && !['player', 'court_owner'].includes(req.body.role)) fail(422, 'VALIDATION_ERROR', 'Only players and court owners may sign up');
    next();
  }, validate(z.object({ firstName: text.max(100), lastName: text.max(100), email, password, role: z.enum(['player', 'court_owner']) }).strict()), controller.postSignup);
  router.post('/login', authLimit, validate(z.object({ email, password: z.string().min(1).max(256) }).strict()), controller.postLogin);
  router.get('/me', requireAuth, controller.getMe);
  router.post('/logout', controller.postLogout);
  // No mail transport has been configured; do not claim a reset email was sent.
  router.post('/forgot-password', authLimit, validate(z.object({ email }).strict()), controller.postForgotPassword);
  return router;
}
