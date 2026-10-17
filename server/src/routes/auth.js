import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../middleware/validate.js';
import { fail } from '../utils/http.js';
import { text } from '../validators/common.js';
import { email, password } from '../validators/auth.js';
import { createAuthController } from '../controllers/auth.js';
import { passwordRecovery } from '../services/password-recovery.js';
import { googleConfigured, googleEnabled, googleOnlyAccounts, integrationEnabled, recoveryConfigured, resendEnabled, setIntegration } from '../services/integrations.js';
import { roles } from '../middleware/require-role.js';

export async function authRouter(models, config, requireAuth, authLimit) {
  const router = Router();
  const controller = await createAuthController(models, config);
  const recovery = passwordRecovery(models, config);

  router.get('/google/status', async (_req, res) => res.json({ data: { enabled: await googleEnabled(models, config) } }));
  router.get('/integrations/status', async (_req, res) => res.json({ data: {
    google: await googleEnabled(models, config),
    leaflet: await integrationEnabled(models, 'leaflet'),
    resend: await resendEnabled(models, config),
  } }));
  router.get('/integrations/history', requireAuth, roles('superadmin'), async (_req, res) => res.json({ data:
    await models.integration_audit.find().sort({ changedAt: -1, _id: -1 }).limit(50).lean(),
  }));
  router.get('/integrations', requireAuth, roles('superadmin'), async (_req, res) => res.json({ data: {
    google: { enabled: await googleEnabled(models, config), configured: googleConfigured(config),
      recoveryConfigured: recoveryConfigured(config), googleOnlyAccounts: await googleOnlyAccounts(models) },
    leaflet: { enabled: await integrationEnabled(models, 'leaflet'), configured: true },
    resend: { enabled: await resendEnabled(models, config), configured: recoveryConfigured(config) },
  } }));
  router.patch('/integrations/google', requireAuth, roles('superadmin'), validate(z.object({ enabled: z.boolean() }).strict()), async (req, res) => {
    if (req.input.enabled && !googleConfigured(config)) fail(409, 'NOT_CONFIGURED', 'Configure Google OAuth before enabling it.');
    if (!req.input.enabled && await googleOnlyAccounts(models) > 0) {
      fail(409, 'ACCESS_AT_RISK', 'Google-only users must set passwords through verified email recovery before disabling Google.');
    }
    await setIntegration(models, 'google_auth', req.input.enabled, req.user);
    res.json({ data: { enabled: req.input.enabled } });
  });
  router.patch('/integrations/:key', requireAuth, roles('superadmin'), validate(z.object({ enabled: z.boolean() }).strict()), async (req, res) => {
    const key = req.params.key;
    if (!['leaflet', 'resend'].includes(key)) fail(404, 'NOT_FOUND', 'Unknown integration.');
    if (key === 'resend' && req.input.enabled && !recoveryConfigured(config)) fail(409, 'NOT_CONFIGURED', 'Configure Resend before enabling it.');
    await setIntegration(models, key, req.input.enabled, req.user);
    res.json({ data: { enabled: req.input.enabled } });
  });

  router.get('/google', controller.startGoogle);
  router.get('/google/callback', controller.finishGoogle);
  router.get('/google/pending', controller.getPendingGoogle);
  router.post('/google/complete', authLimit, validate(z.object({ role: z.enum(['player', 'court_owner']), password }).strict()), controller.completeGoogle);

  router.post('/signup', authLimit, (req, _res, next) => {
    if (req.body?.role && !['player', 'court_owner'].includes(req.body.role)) fail(422, 'VALIDATION_ERROR', 'Only players and court owners may sign up');
    next();
  }, validate(z.object({ firstName: text.max(100), lastName: text.max(100), email, password, role: z.enum(['player', 'court_owner']) }).strict()), controller.postSignup);
  router.post('/login', authLimit, validate(z.object({ email, password: z.string().min(1).max(256) }).strict()), controller.postLogin);
  router.get('/me', requireAuth, controller.getMe);
  router.post('/logout', controller.postLogout);
  router.post('/forgot-password', authLimit, validate(z.object({ email }).strict()), recovery.request);
  router.post('/reset-password', authLimit, validate(z.object({ token: z.string().regex(/^[a-f0-9]{64}$/), password }).strict()), recovery.reset);
  return router;
}
