import { nameSuffix } from '../validators/profile.js';
import { playerName } from '../../../shared/player-name.mjs';
import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../middleware/validate.js';
import { fail } from '../utils/http.js';
import { text } from '../validators/common.js';
import { adminPin, email, password, termsVersion } from '../validators/auth.js';
import { createAuthController } from '../controllers/auth.js';
import { passwordRecovery } from '../services/password-recovery.js';
import { CONFIRMATION_PURPOSES, integrationConfirmation } from '../services/integration-confirmation.js';
import { defaultsConfigured, googleConfigured, googleEnabled, googleOnlyAccounts, googleSettings, integrationCatalog, integrationConfigured, integrationEnabled, integrationNames, integrationState, maskSecret, previewCredentials, setIntegration, setIntegrationCredentials } from '../services/integrations.js';
import { verifyIntegrationCredentials } from '../services/integration-verification.js';
import { notifyUsers } from '../services/notifications.js';
import { roles } from '../middleware/require-role.js';
import { recaptchaGuard } from '../middleware/recaptcha.js';
import { limit } from '../middleware/security.js';
import { ipKeyGenerator } from 'express-rate-limit';
import { createAdminRecoveryController } from '../controllers/admin-recovery.js';

export async function authRouter(models, config, requireAuth, authLimit) {
  const router = Router();
  const controller = await createAuthController(models, config);
  const recovery = passwordRecovery(models, config);
  const accountRecovery = createAdminRecoveryController(models, null, config);
  const verification = integrationConfirmation(models, config);
  const recaptcha = recaptchaGuard(models, config);
  const integrationLimit = limit(15 * 60000, 30);
  router.use('/integrations', integrationLimit);
  // The email-code endpoints get their own bucket keyed by IP and address: a campus or
  // hosting proxy shares one IP, and one person's retries must not lock out everyone else.
  const codeRequestKey = req => `${ipKeyGenerator(req.ip)}:${String(req.body?.email || req.session?.pendingGoogle?.email || '').toLowerCase()}`;
  const codeRequestLimit = limit(15 * 60000, 10, codeRequestKey);
  const confirmationInput = z.object({ pin: z.string().regex(/^\d{6}$/, 'Enter the 6-digit admin PIN') }).strict();
  const otpInput = z.object({ code: z.string().regex(/^\d{6}$/) }).strict();
  // Any newly typed value is checked as part of the full set it produces; pure resets to server defaults are trusted.
  const verifyChange = async (req, name, fields) => {
    if (!Object.values(fields).some(value => typeof value === 'string' && value.trim())) return;
    const next = await previewCredentials(models, config, name, fields);
    if (!integrationConfigured(name, next)) {
      fail(422, 'INCOMPLETE_CREDENTIALS', 'Enter every credential for this integration, or reset it to the server defaults.');
    }
    await verifyIntegrationCredentials(name, next, { token: req.input.verificationToken, remoteIp: req.ip });
  };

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
  router.get('/integrations/history', requireAuth, roles('superadmin'), async (_req, res) => {
    const rows = await models.admin_audit.find({ targetType: 'integration' }).sort({ createdAt: -1, _id: -1 }).limit(50).lean();
    const [settings, admins] = await Promise.all([
      models.integration_settings.find({ _id: { $in: rows.map(row => row.targetId) } }).select('key').lean(),
      models.users.find({ _id: { $in: rows.map(row => row.actorId).filter(Boolean) } }).select('email profile.firstName profile.lastName profile.suffix').lean(),
    ]);
    const keys = new Map(settings.map(item => [String(item._id), item.key]));
    const people = new Map(admins.map(item => [String(item._id), item]));
    // Same shape the old integration_audit rows had, so the settings history UI is unchanged.
    res.json({ data: rows.map(row => {
      const person = people.get(String(row.actorId));
      const credentials = row.action.endsWith('_credentials_updated');
      return {
        _id: row._id, key: keys.get(String(row.targetId)), changedAt: row.createdAt, changedBy: row.actorId,
        action: credentials ? 'credentials_updated' : 'enabled_changed',
        // Credential rows keep the changed field names (never values) in reason.
        changedFields: credentials ? row.reason.split(', ').filter(Boolean) : [],
        previousEnabled: row.before === 'true', enabled: row.after === 'true',
        changedByName: playerName(person?.profile) || person?.email || 'Unknown admin',
        changedByEmail: person?.email ?? '',
      };
    }) });
  });
  router.get('/integrations', requireAuth, roles('superadmin'), async (_req, res) => {
    const states = Object.fromEntries((await Promise.all(integrationNames.map(name => integrationState(models, config, name))))
      .map(state => [state.name, state]));
    const google = states.google.credentials;
    const resend = states.resend.credentials;
    const recaptcha = states.recaptcha.credentials;
    const leaflet = states.leaflet.credentials;
    const base = Object.fromEntries(integrationNames.map(name => [name, {
      enabled: states[name].enabled, configured: states[name].configured,
      defaultsConfigured: defaultsConfigured(name, config),
    }]));
    res.json({ data: {
      ...base,
      google: { ...base.google,
        recoveryConfigured: states.resend.configured, googleOnlyAccounts: await googleOnlyAccounts(models),
        clientId: { value: google.clientId, default: config.GOOGLE_CLIENT_ID, overridden: google.clientIdOverridden },
        clientSecret: { configured: Boolean(google.clientSecret), overridden: google.clientSecretOverridden } },
      resend: { ...base.resend,
        apiKey: { configured: Boolean(resend.apiKey), overridden: resend.apiKeyOverridden, masked: maskSecret(resend.apiKey) },
        fromEmail: { value: resend.fromEmail, default: config.BREVO_FROM_EMAIL, overridden: resend.fromEmailOverridden } },
      recaptcha: { ...base.recaptcha,
        siteKey: { value: recaptcha.siteKey, default: config.RECAPTCHA_SITE_KEY, overridden: recaptcha.siteKeyOverridden },
        secretKey: { configured: Boolean(recaptcha.secretKey), overridden: recaptcha.secretKeyOverridden,
          defaultConfigured: Boolean(config.RECAPTCHA_SECRET_KEY) } },
      leaflet: { ...base.leaflet,
        latitude: { value: leaflet.latitude, overridden: leaflet.latitudeOverridden },
        longitude: { value: leaflet.longitude, overridden: leaflet.longitudeOverridden } },
    } });
  });
  router.post('/integrations/request-otp', requireAuth, roles('superadmin'),
    validate(z.object({ force: z.boolean().optional(), purpose: z.enum(Object.keys(CONFIRMATION_PURPOSES)).optional() }).strict()), verification.requestOtp);
  // Runs before the approval check so a blocked reset does not use up the email code and PIN.
  const guardGoogleReset = async (_req, _res, next) => {
    const google = await integrationState(models, config, 'google');
    const overridden = google.credentials.clientIdOverridden || google.credentials.clientSecretOverridden;
    if (overridden && google.enabled && !defaultsConfigured('google', config) && await googleOnlyAccounts(models) > 0) {
      fail(409, 'ACCESS_AT_RISK', 'The server has no default Google credentials, so a reset would turn off Google sign-in. Google-only users must set passwords through verified email recovery first.');
    }
    next();
  };
  router.post('/integrations/reset-defaults', requireAuth, roles('superadmin'), validate(z.object({}).strict()),
    guardGoogleReset, verification.requireResetApproval, async (req, res) => {
      const resettable = {
        google: ['googleClientId', 'googleClientSecret'],
        recaptcha: ['recaptchaSiteKey', 'recaptchaSecretKey'],
        resend: ['resendApiKey', 'resendFromEmail'],
        leaflet: ['leafletLatitude', 'leafletLongitude'],
      };
      const reset = [];
      for (const [name, fields] of Object.entries(resettable)) {
        const { key } = integrationCatalog[name];
        const setting = await models.integration_settings.findOne({ key }).lean();
        const stored = fields.filter(field => setting?.[field] !== undefined);
        if (!stored.length) continue;
        await setIntegrationCredentials(models, key, Object.fromEntries(stored.map(field => [field, null])), req.user, config);
        reset.push(name);
      }
      res.json({ data: { reset } });
    });
  router.post('/integrations/verify-otp', requireAuth, roles('superadmin'),
    validate(otpInput), verification.verifyOtp);
  router.post('/integrations/verify-pin', requireAuth, roles('superadmin'),
    validate(confirmationInput), verification.verifyPin);
  router.get('/admin-pin', requireAuth, roles('superadmin'), verification.pinStatus);
  router.put('/admin-pin', requireAuth, roles('superadmin'), integrationLimit,
    validate(z.object({ pin: adminPin, password: z.string().max(200).optional() }).strict()), verification.setPin);
  const optionalCredentials = z.object({
    enabled: z.boolean().optional(),
    clientId: z.union([z.string().trim().max(300), z.null()]).optional(),
    clientSecret: z.union([z.string().trim().max(500), z.null()]).optional(),
  }).strict().refine(value => Object.values(value).some(item => item !== undefined), 'Nothing to update');
  router.patch('/integrations/google', requireAuth, roles('superadmin'), validate(optionalCredentials), verification.requireApproval, async (req, res) => {
    const wasEnabled = await googleEnabled(models, config);
    if (req.input.clientId !== undefined || req.input.clientSecret !== undefined) {
      const fields = { googleClientId: req.input.clientId, googleClientSecret: req.input.clientSecret };
      await verifyChange(req, 'google', fields);
      await setIntegrationCredentials(models, 'google_auth', fields, req.user, config);
    }
    const { credentials } = await googleSettings(models, config);
    if (req.input.enabled === true && !googleConfigured(credentials)) fail(409, 'NOT_CONFIGURED', 'Configure Google OAuth before enabling it.');
    if (req.input.enabled === false && await googleOnlyAccounts(models) > 0) {
      fail(409, 'ACCESS_AT_RISK', 'Google-only users must set passwords through verified email recovery before disabling Google.');
    }
    if (req.input.enabled !== undefined) await setIntegration(models, 'google_auth', req.input.enabled, req.user);
    const enabled = googleConfigured(credentials) && await integrationEnabled(models, 'google_auth');
    // Users only hear that Google sign-in is down or back; who changed it and why stays in the audit log.
    if (enabled !== wasEnabled) await notifyUsers(models, {}, enabled
      ? { type: 'system', title: 'Google sign-in is available', message: 'You can sign in with Google again.' }
      : { type: 'system', title: 'Google sign-in is unavailable', message: 'Google sign-in is currently unavailable. Sign in with your email and password instead.' });
    res.json({ data: { enabled } });
  });
  const integrationUpdate = z.object({
    enabled: z.boolean().optional(),
    apiKey: z.union([z.string().trim().max(500), z.null()]).optional(),
    fromEmail: z.union([z.string().trim().max(320), z.null()]).optional(),
    siteKey: z.union([z.string().trim().max(500), z.null()]).optional(),
    secretKey: z.union([z.string().trim().max(500), z.null()]).optional(),
    latitude: z.union([z.number().min(-90).max(90), z.null()]).optional(),
    longitude: z.union([z.number().min(-180).max(180), z.null()]).optional(),
    verificationToken: z.string().trim().max(4000).optional(),
  }).strict().refine(value => Object.keys(value).some(name => name !== 'verificationToken'), 'Nothing to update');
  const credentialFields = {
    resend: { apiKey: 'resendApiKey', fromEmail: 'resendFromEmail' },
    recaptcha: { siteKey: 'recaptchaSiteKey', secretKey: 'recaptchaSecretKey' },
    leaflet: { latitude: 'leafletLatitude', longitude: 'leafletLongitude' },
  };
  router.patch('/integrations/:key', requireAuth, roles('superadmin'), (req, _res, next) => {
    if (!Object.hasOwn(integrationCatalog, req.params.key)) fail(404, 'NOT_FOUND', 'Unknown integration.');
    next();
  }, validate(integrationUpdate), (req, _res, next) => {
    const key = req.params.key;
    const mapping = credentialFields[key] ?? {};
    const unsupported = Object.keys(req.input).some(name => name !== 'enabled'
      && !(name === 'verificationToken' && key === 'recaptcha') && !Object.hasOwn(mapping, name));
    if (unsupported) fail(400, 'VALIDATION_ERROR', 'This integration has no credentials to configure.');
    next();
  }, verification.requireApproval, async (req, res) => {
    const key = req.params.key;
    const definition = integrationCatalog[key];
    const mapping = credentialFields[key] ?? {};
    const provided = Object.keys(mapping).filter(name => req.input[name] !== undefined);
    if (provided.length) {
      const fields = Object.fromEntries(provided.map(name => [mapping[name], req.input[name]]));
      await verifyChange(req, key, fields);
      await setIntegrationCredentials(models, definition.key, fields, req.user, config);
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
  router.post('/google/request-code', codeRequestLimit, validate(z.object({}).strict()), controller.requestGoogleCode);
  router.post('/google/verify-code', codeRequestLimit, validate(otpInput), controller.verifyGoogleCode);
  router.post('/google/complete', codeRequestLimit, validate(z.object({ role: z.enum(['player', 'court_owner']), password, suffix: nameSuffix, termsVersion: termsVersion.optional() }).strict()), controller.completeGoogle);

  router.post('/email-available', limit(15 * 60000, 30), validate(z.object({ email }).strict()), controller.checkEmail);
  // The code request already passed reCAPTCHA, so the final signup with that code skips it.
  router.post('/signup/request-code', codeRequestLimit, recaptcha, validate(z.object({ email }).strict()), controller.requestSignupCode);
  router.post('/signup', authLimit, (req, res, next) => (typeof req.body?.code === 'string' ? next() : recaptcha(req, res, next)), (req, _res, next) => {
    if (req.body?.role && !['player', 'court_owner'].includes(req.body.role)) fail(422, 'VALIDATION_ERROR', 'Only players and court owners may sign up');
    next();
  }, validate(z.object({ firstName: text.max(100), lastName: text.max(100), suffix: nameSuffix, email, password, role: z.enum(['player', 'court_owner']),
    termsVersion: termsVersion.optional(), code: z.string().regex(/^\d{6}$/).optional() }).strict()), controller.postSignup);
  router.post('/login', authLimit, recaptcha, validate(z.object({ email, password: z.string().min(1).max(256) }).strict()), controller.postLogin);
  router.get('/me', requireAuth, controller.getMe);
  // Own limiter so changing a password does not use up the shared sign-in budget.
  router.post('/change-password/request-code', requireAuth, limit(15 * 60000, 10), validate(z.object({}).strict()), controller.requestPasswordCode);
  router.post('/change-password', requireAuth, limit(15 * 60000, 10), validate(z.object({ currentPassword: z.string().min(1).max(256).optional(), password,
    code: z.string().regex(/^\d{6}$/).optional() }).strict()), controller.postChangePassword);
  router.post('/logout', controller.postLogout);
  router.post('/forgot-password', authLimit, recaptcha, validate(z.object({ email }).strict()), recovery.request);
  router.post('/reset-password', authLimit, recaptcha, validate(z.object({ token: z.string().regex(/^(\d{6}|[a-f\d]{64})$/), password }).strict()), recovery.reset);
  // Logged-out objection from the old-email holder; the token is single-use and expires with the hold.
  router.get('/recovery/objection/:id', accountRecovery.objectToRecovery);
  return router;
}
