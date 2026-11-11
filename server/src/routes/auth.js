import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../middleware/validate.js';
import { fail } from '../utils/http.js';
import { text } from '../validators/common.js';
import { email, password } from '../validators/auth.js';
import { createAuthController } from '../controllers/auth.js';
import { passwordRecovery } from '../services/password-recovery.js';
import { integrationConfirmation } from '../services/integration-confirmation.js';
import { googleConfigured, googleEnabled, googleOnlyAccounts, googleSettings, integrationCatalog, integrationEnabled, integrationNames, integrationState, maskSecret, setIntegration, setIntegrationCredentials } from '../services/integrations.js';
import { roles } from '../middleware/require-role.js';
import { recaptchaGuard } from '../middleware/recaptcha.js';
import { limit } from '../middleware/security.js';

export async function authRouter(models, config, requireAuth, authLimit) {
  const router = Router();
  const controller = await createAuthController(models, config);
  const recovery = passwordRecovery(models, config);
  const verification = integrationConfirmation(models, config);
  const recaptcha = recaptchaGuard(models, config);
  const integrationLimit = limit(15 * 60000, 30);
  const confirmationInput = z.object({ pin: z.string().trim().min(1).max(200) }).strict();
  const otpInput = z.object({ code: z.string().regex(/^\d{6}$/) }).strict();

  router.get('/google/status', async (_req, res) => res.json({ data: { enabled: await googleEnabled(models, config) } }));
  router.get('/recaptcha', async (_req, res) => {
    const state = await integrationState(models, config, 'recaptcha');
    res.json({ data: { enabled: state.enabled, siteKey: state.enabled ? state.credentials.siteKey : '' } });
  });
  router.get('/leaflet', async (_req, res) => {
    const state = await integrationState(models, config, 'leaflet');
    res.json({ data: {
      enabled: state.enabled,
      latitude: state.enabled ? state.credentials.latitude : null,
      longitude: state.enabled ? state.credentials.longitude : null,
    } });
  });
  router.get('/integrations/status', async (_req, res) => {
    const states = await Promise.all(integrationNames.map(name => integrationState(models, config, name)));
    res.json({ data: Object.fromEntries(states.map(state => [state.name, state.enabled])) });
  });
  router.get('/integrations/history', requireAuth, roles('superadmin'), async (_req, res) => res.json({ data:
    await models.integration_audit.find().sort({ changedAt: -1, _id: -1 }).limit(50).lean(),
  }));
  router.get('/integrations', requireAuth, roles('superadmin'), async (_req, res) => {
    const states = Object.fromEntries((await Promise.all(integrationNames.map(name => integrationState(models, config, name))))
      .map(state => [state.name, state]));
    const google = states.google.credentials;
    const resend = states.resend.credentials;
    const recaptcha = states.recaptcha.credentials;
    const leaflet = states.leaflet.credentials;
    res.json({ data: {
      ...Object.fromEntries(integrationNames.map(name => [name, {
        enabled: states[name].enabled, configured: states[name].configured,
      }])),
      google: { enabled: states.google.enabled, configured: states.google.configured,
        recoveryConfigured: states.resend.configured, googleOnlyAccounts: await googleOnlyAccounts(models),
        clientId: { value: google.clientId, default: config.GOOGLE_CLIENT_ID, overridden: google.clientIdOverridden },
        clientSecret: { configured: Boolean(google.clientSecret), overridden: google.clientSecretOverridden } },
      resend: { enabled: states.resend.enabled, configured: states.resend.configured,
        apiKey: { configured: Boolean(resend.apiKey), overridden: resend.apiKeyOverridden, masked: maskSecret(resend.apiKey) },
        fromEmail: { value: resend.fromEmail, default: config.RESEND_FROM_EMAIL, overridden: resend.fromEmailOverridden } },
      recaptcha: { enabled: states.recaptcha.enabled, configured: states.recaptcha.configured,
        siteKey: { value: recaptcha.siteKey, default: config.RECAPTCHA_SITE_KEY, overridden: recaptcha.siteKeyOverridden },
        secretKey: { configured: Boolean(recaptcha.secretKey), overridden: recaptcha.secretKeyOverridden,
          defaultConfigured: Boolean(config.RECAPTCHA_SECRET_KEY) } },
      leaflet: { enabled: states.leaflet.enabled, configured: states.leaflet.configured,
        latitude: { value: leaflet.latitude, overridden: leaflet.latitudeOverridden },
        longitude: { value: leaflet.longitude, overridden: leaflet.longitudeOverridden } },
    } });
  });
  router.post('/integrations/request-otp', requireAuth, roles('superadmin'), integrationLimit, verification.requestOtp);
  router.post('/integrations/verify-otp', requireAuth, roles('superadmin'), integrationLimit,
    validate(otpInput), verification.verifyOtp);
  router.post('/integrations/verify-pin', requireAuth, roles('superadmin'), integrationLimit,
    validate(confirmationInput), verification.verifyPin);
  const optionalCredentials = z.object({
    enabled: z.boolean().optional(),
    clientId: z.union([z.string().trim().max(300), z.null()]).optional(),
    clientSecret: z.union([z.string().trim().max(500), z.null()]).optional(),
  }).strict().refine(value => Object.values(value).some(item => item !== undefined), 'Nothing to update');
  router.patch('/integrations/google', requireAuth, roles('superadmin'), validate(optionalCredentials), verification.requireApproval, async (req, res) => {
    if (req.input.clientId !== undefined || req.input.clientSecret !== undefined) {
      await setIntegrationCredentials(models, 'google_auth',
        { googleClientId: req.input.clientId, googleClientSecret: req.input.clientSecret }, req.user, config);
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
    siteKey: z.union([z.string().trim().max(500), z.null()]).optional(),
    secretKey: z.union([z.string().trim().max(500), z.null()]).optional(),
    latitude: z.union([z.number().min(-90).max(90), z.null()]).optional(),
    longitude: z.union([z.number().min(-180).max(180), z.null()]).optional(),
  }).strict().refine(value => Object.values(value).some(item => item !== undefined), 'Nothing to update');
  const credentialFields = {
    resend: { apiKey: 'resendApiKey', fromEmail: 'resendFromEmail' },
    recaptcha: { siteKey: 'recaptchaSiteKey', secretKey: 'recaptchaSecretKey' },
    leaflet: { latitude: 'leafletLatitude', longitude: 'leafletLongitude' },
  };
  router.patch('/integrations/:key', requireAuth, roles('superadmin'), validate(integrationUpdate), verification.requireApproval, async (req, res) => {
    const key = req.params.key;
    const definition = integrationCatalog[key];
    if (!definition || key === 'google') fail(404, 'NOT_FOUND', 'Unknown integration.');
    const mapping = credentialFields[key] ?? {};
    const provided = ['apiKey', 'fromEmail', 'siteKey', 'secretKey', 'latitude', 'longitude'].filter(name => req.input[name] !== undefined);
    if (provided.some(name => !mapping[name])) fail(400, 'VALIDATION_ERROR', 'This integration has no credentials to configure.');
    if (provided.length) {
      await setIntegrationCredentials(models, definition.key,
        Object.fromEntries(provided.map(name => [mapping[name], req.input[name]])), req.user, config);
    }
    if (req.input.enabled === true || provided.length) {
      const state = await integrationState(models, config, key);
      if (req.input.enabled === true && !state.configured) {
        fail(409, 'NOT_CONFIGURED', `Configure ${key} before enabling it.`);
      }
    }
    if (req.input.enabled !== undefined) await setIntegration(models, definition.key, req.input.enabled, req.user);
    res.json({ data: { enabled: (await integrationState(models, config, key)).enabled } });
  });

  router.get('/google', controller.startGoogle);
  router.get('/google/callback', controller.finishGoogle);
  router.get('/google/pending', controller.getPendingGoogle);
  router.post('/google/complete', authLimit, validate(z.object({ role: z.enum(['player', 'court_owner']), password }).strict()), controller.completeGoogle);

  router.post('/signup', authLimit, recaptcha, (req, _res, next) => {
    if (req.body?.role && !['player', 'court_owner'].includes(req.body.role)) fail(422, 'VALIDATION_ERROR', 'Only players and court owners may sign up');
    next();
  }, validate(z.object({ firstName: text.max(100), lastName: text.max(100), email, password, role: z.enum(['player', 'court_owner']) }).strict()), controller.postSignup);
  router.post('/login', authLimit, recaptcha, validate(z.object({ email, password: z.string().min(1).max(256) }).strict()), controller.postLogin);
  router.get('/me', requireAuth, controller.getMe);
  router.post('/logout', controller.postLogout);
  router.post('/forgot-password', authLimit, recaptcha, validate(z.object({ email }).strict()), recovery.request);
  router.post('/reset-password', authLimit, recaptcha, validate(z.object({ token: z.string().regex(/^\d{6}$/), password }).strict()), recovery.reset);
  return router;
}
