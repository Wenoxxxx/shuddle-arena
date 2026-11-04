import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../middleware/validate.js';
import { fail } from '../utils/http.js';
import { text } from '../validators/common.js';
import { email, password } from '../validators/auth.js';
import { createAuthController } from '../controllers/auth.js';
import { passwordRecovery } from '../services/password-recovery.js';
import { googleConfigured, googleEnabled, googleOnlyAccounts, googleSettings, integrationEnabled, maskSecret, recoveryConfigured, resendEnabled, resendSettings, setIntegration, setIntegrationCredentials } from '../services/integrations.js';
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
  router.get('/integrations', requireAuth, roles('superadmin'), async (_req, res) => {
    const [{ credentials: google }, { credentials: resend }] = await Promise.all([
      googleSettings(models, config), resendSettings(models, config),
    ]);
    res.json({ data: {
      google: { enabled: googleConfigured(google) && await integrationEnabled(models, 'google_auth'),
        configured: googleConfigured(google), recoveryConfigured: recoveryConfigured(resend),
        googleOnlyAccounts: await googleOnlyAccounts(models),
        clientId: { value: google.clientId, default: config.GOOGLE_CLIENT_ID, overridden: google.clientIdOverridden },
        clientSecret: { configured: Boolean(google.clientSecret), overridden: google.clientSecretOverridden } },
      leaflet: { enabled: await integrationEnabled(models, 'leaflet'), configured: true },
      resend: { enabled: recoveryConfigured(resend) && await integrationEnabled(models, 'resend'),
        configured: recoveryConfigured(resend),
        apiKey: { configured: Boolean(resend.apiKey), overridden: resend.apiKeyOverridden, masked: maskSecret(resend.apiKey) },
        fromEmail: { value: resend.fromEmail, default: config.RESEND_FROM_EMAIL, overridden: resend.fromEmailOverridden } },
    } });
  });
  const optionalCredentials = z.object({
    enabled: z.boolean().optional(),
    clientId: z.union([z.string().trim().max(300), z.null()]).optional(),
    clientSecret: z.union([z.string().trim().max(500), z.null()]).optional(),
  }).strict().refine(value => Object.values(value).some(item => item !== undefined), 'Nothing to update');
  router.patch('/integrations/google', requireAuth, roles('superadmin'), validate(optionalCredentials), async (req, res) => {
    if (req.input.clientId !== undefined || req.input.clientSecret !== undefined) {
      await setIntegrationCredentials(models, 'google_auth',
        { googleClientId: req.input.clientId, googleClientSecret: req.input.clientSecret }, req.user);
    }
    const { credentials } = await googleSettings(models, config);
    if (req.input.enabled === true && !googleConfigured(credentials)) fail(409, 'NOT_CONFIGURED', 'Configure Google OAuth before enabling it.');
    if (req.input.enabled === false && await googleOnlyAccounts(models) > 0) {
      fail(409, 'ACCESS_AT_RISK', 'Google-only users must set passwords through verified email recovery before disabling Google.');
    }
    if (req.input.enabled !== undefined) await setIntegration(models, 'google_auth', req.input.enabled, req.user);
    res.json({ data: { enabled: googleConfigured(credentials) && await integrationEnabled(models, 'google_auth') } });
  });
  const integrationUpdate = z.object({
    enabled: z.boolean().optional(),
    apiKey: z.union([z.string().trim().max(500), z.null()]).optional(),
    fromEmail: z.union([z.string().trim().max(320), z.null()]).optional(),
  }).strict().refine(value => Object.values(value).some(item => item !== undefined), 'Nothing to update');
  router.patch('/integrations/:key', requireAuth, roles('superadmin'), validate(integrationUpdate), async (req, res) => {
    const key = req.params.key;
    if (!['leaflet', 'resend'].includes(key)) fail(404, 'NOT_FOUND', 'Unknown integration.');
    if (key === 'leaflet' && (req.input.apiKey !== undefined || req.input.fromEmail !== undefined)) {
      fail(400, 'VALIDATION_ERROR', 'Leaflet has no credentials to configure.');
    }
    if (key === 'resend' && (req.input.apiKey !== undefined || req.input.fromEmail !== undefined)) {
      await setIntegrationCredentials(models, 'resend',
        { resendApiKey: req.input.apiKey, resendFromEmail: req.input.fromEmail }, req.user);
    }
    if (key === 'resend' && req.input.enabled === true) {
      const { credentials } = await resendSettings(models, config);
      if (!recoveryConfigured(credentials)) fail(409, 'NOT_CONFIGURED', 'Configure Resend before enabling it.');
    }
    if (req.input.enabled !== undefined) await setIntegration(models, key, req.input.enabled, req.user);
    res.json({ data: { enabled: await integrationEnabled(models, key) } });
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
