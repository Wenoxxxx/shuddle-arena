import { decryptIntegrationSecret, encryptIntegrationSecret } from '../security/integration-secrets.js';
import { recordActivity } from './activity.js';

const clean = value => typeof value === 'string' ? value.trim() : '';

export const maskSecret = value => {
  const secret = clean(value);
  if (!secret) return '';
  return secret.length <= 3 ? '••••' : `${secret.slice(0, 3)}${'•'.repeat(secret.length - 3)}`;
};

export const settingValue = (setting, field, fallback) => clean(setting?.[field]) || clean(fallback);

function secretValue(setting, field, fallback, config, provider) {
  const stored = setting?.[field];
  const resolved = typeof stored === 'string'
    ? decryptIntegrationSecret(stored, config, provider, field)
    : '';
  return clean(resolved) || clean(fallback);
}

export function googleCredentials(setting, config) {
  const clientId = settingValue(setting, 'googleClientId', config.GOOGLE_CLIENT_ID);
  const clientSecret = secretValue(setting, 'googleClientSecret', config.GOOGLE_CLIENT_SECRET, config, 'google_auth');
  return {
    clientId, clientSecret, redirectUri: config.GOOGLE_REDIRECT_URI,
    clientIdOverridden: Boolean(clean(setting?.googleClientId)),
    clientSecretOverridden: Boolean(clean(setting?.googleClientSecret)),
  };
}

export function resendCredentials(setting, config) {
  const apiKey = secretValue(setting, 'resendApiKey', config.BREVO_API_KEY, config, 'resend');
  const fromEmail = settingValue(setting, 'resendFromEmail', config.BREVO_FROM_EMAIL);
  return {
    apiKey, fromEmail,
    apiKeyOverridden: Boolean(clean(setting?.resendApiKey)),
    fromEmailOverridden: Boolean(clean(setting?.resendFromEmail)),
  };
}

/**
 * Registry for availability gating. Every integration resolves credentials from a stored
 * override or the environment. When `required` fields are missing, `enabled` is forced false
 * even if an admin previously enabled it, so empty environment defaults disable the service.
 * Add future integrations here to inherit the same gating and public status reporting.
 */
export const integrationCatalog = {
  google: { key: 'google_auth', credentials: googleCredentials, required: ['clientId', 'clientSecret'] },
  recaptcha: { key: 'recaptcha', credentials: recaptchaCredentials, required: ['siteKey', 'secretKey'] },
  drive: { key: 'drive', credentials: () => ({}), required: [] },
  leaflet: { key: 'leaflet', credentials: leafletCredentials, required: [] },
  resend: { key: 'resend', credentials: resendCredentials, required: ['apiKey', 'fromEmail'] },
  pdf_reports: { key: 'pdf_reports', credentials: () => ({}), required: [] },
  calendar: { key: 'calendar', credentials: () => ({}), required: [] },
};
export const integrationNames = Object.keys(integrationCatalog);

export function integrationConfigured(name, credentials) {
  const definition = integrationCatalog[name];
  return Boolean(definition) && definition.required.every(field => Boolean(credentials?.[field]));
}

export async function integrationState(models, config, name) {
  const definition = integrationCatalog[name];
  if (!definition) return null;
  const setting = await models.integration_settings.findOne({ key: definition.key }).lean();
  const credentials = definition.credentials(setting, config);
  const configured = integrationConfigured(name, credentials);
  return { name, key: definition.key, setting, credentials, configured, enabled: configured && setting?.enabled !== false };
}

export function recaptchaCredentials(setting, config) {
  const siteKey = settingValue(setting, 'recaptchaSiteKey', config.RECAPTCHA_SITE_KEY);
  const secretKey = secretValue(setting, 'recaptchaSecretKey', config.RECAPTCHA_SECRET_KEY, config, 'recaptcha');
  return {
    siteKey, secretKey,
    siteKeyOverridden: Boolean(clean(setting?.recaptchaSiteKey)),
    secretKeyOverridden: Boolean(clean(setting?.recaptchaSecretKey)),
  };
}

/** Credentials an update would produce: undefined keeps a field, null or blank falls back to the server default. */
export async function previewCredentials(models, config, name, fields) {
  const definition = integrationCatalog[name];
  const setting = { ...await models.integration_settings.findOne({ key: definition.key }).lean() };
  for (const [field, value] of Object.entries(fields)) {
    if (value === undefined) continue;
    if (value === null || (typeof value === 'string' && !value.trim())) delete setting[field];
    else setting[field] = value;
  }
  return definition.credentials(setting, config);
}

/** Whether the server environment alone configures this integration (what a reset falls back to). */
export const defaultsConfigured = (name, config) => integrationConfigured(name, integrationCatalog[name].credentials(null, config));

export const googleConfigured = credentials => integrationConfigured('google', credentials);
export const recoveryConfigured = credentials => integrationConfigured('resend', credentials);

const finiteOrNull = value => typeof value === 'number' && Number.isFinite(value) ? value : null;

export function leafletCredentials(setting) {
  const latitude = finiteOrNull(setting?.leafletLatitude);
  const longitude = finiteOrNull(setting?.leafletLongitude);
  return {
    latitude, longitude,
    latitudeOverridden: latitude !== null,
    longitudeOverridden: longitude !== null,
  };
}

export async function integrationEnabled(models, key) {
  const setting = await models.integration_settings.findOne({ key }).lean();
  return setting?.enabled !== false;
}

export async function googleSettings(models, config) {
  const state = await integrationState(models, config, 'google');
  return { setting: state.setting, credentials: state.credentials };
}

export async function resendSettings(models, config) {
  const state = await integrationState(models, config, 'resend');
  return { setting: state.setting, credentials: state.credentials };
}

export async function resendEnabled(models, config) {
  return (await integrationState(models, config, 'resend')).enabled;
}

export async function googleEnabled(models, config) {
  return (await integrationState(models, config, 'google')).enabled;
}

export const googleOnlyAccounts = models => models.users.countDocuments({
  googleId: { $exists: true }, passwordSetAt: { $exists: false }, status: 'active',
});

/** Undefined keeps an existing override; null or blank removes it so the environment default applies. */
const secretFields = new Set(['googleClientSecret', 'resendApiKey', 'recaptchaSecretKey']);

function credentialUpdate(key, fields, admin, config) {
  const set = { updatedAt: new Date(), updatedBy: admin._id };
  const unset = {};
  for (const [field, value] of Object.entries(fields)) {
    if (value === undefined) continue;
    // Numeric overrides (map coordinates): null or non-finite removes the override.
    if (typeof value === 'number' || value === null) {
      if (typeof value === 'number' && Number.isFinite(value)) set[field] = value;
      else unset[field] = 1;
      continue;
    }
    const cleaned = clean(value);
    if (cleaned) {
      set[field] = secretFields.has(field)
        ? encryptIntegrationSecret(cleaned, config, key, field)
        : cleaned;
    }
    else unset[field] = 1;
  }
  const update = { $set: set, $setOnInsert: { enabled: true } };
  if (Object.keys(unset).length) update.$unset = unset;
  return update;
}

export async function setIntegrationCredentials(models, key, fields, admin, config) {
  const update = credentialUpdate(key, fields, admin, config);
  const changedFields = Object.keys(fields).filter(field => fields[field] !== undefined);
  const session = await models.integration_settings.db.startSession();
  let updated;
  try {
    await session.withTransaction(async () => {
      const previous = await models.integration_settings.findOne({ key }).session(session).lean();
      updated = await models.integration_settings.findOneAndUpdate({ key }, update,
        { upsert: true, new: true, session }).lean();
      if (changedFields.length) {
        const changedAt = new Date();
        const auditEntry = {
          key, previousEnabled: previous?.enabled !== false, enabled: updated.enabled !== false,
          changedAt, changedBy: admin._id,
          changedByName: [admin.profile?.firstName, admin.profile?.lastName].filter(Boolean).join(' ') || admin.email,
          changedByEmail: admin.email, action: 'credentials_updated', changedFields,
        };
        await models.integration_audit.create([auditEntry], { session });
        recordActivity(models, { actorId: admin._id, targetId: updated._id, targetType: 'integration', action: `${key}_credentials_updated`, reason: `${key} credentials updated` });
      }
    });
  } finally {
    await session.endSession();
  }
  return updated;
}

export async function setIntegration(models, key, enabled, admin) {
  const session = await models.integration_settings.db.startSession();
  try {
    await session.withTransaction(async () => {
      const previous = await models.integration_settings.findOne({ key }).session(session).lean();
      const previousEnabled = previous?.enabled !== false;
      if (previousEnabled === enabled) return;
      const changedAt = new Date();
      const updated = await models.integration_settings.findOneAndUpdate({ key },
        { $set: { enabled, updatedAt: changedAt, updatedBy: admin._id } }, { upsert: true, new: true, session }).lean();
      await models.integration_audit.create([{
        key, previousEnabled, enabled, changedAt, changedBy: admin._id,
        changedByName: [admin.profile?.firstName, admin.profile?.lastName].filter(Boolean).join(' ') || admin.email,
        changedByEmail: admin.email, action: 'enabled_changed', changedFields: [],
      }], { session });
      recordActivity(models, { actorId: admin._id, targetId: updated._id, targetType: 'integration', action: `${key}_${enabled ? 'enabled' : 'disabled'}`, reason: `${key} ${enabled ? 'enabled' : 'disabled'}` });
    });
  } finally {
    await session.endSession();
  }
}
