const clean = value => typeof value === 'string' ? value.trim() : '';

export const maskSecret = value => {
  const secret = clean(value);
  if (!secret) return '';
  return secret.length <= 3 ? '••••' : `${secret.slice(0, 3)}${'•'.repeat(secret.length - 3)}`;
};

export const settingValue = (setting, field, fallback) => clean(setting?.[field]) || clean(fallback);

export function googleCredentials(setting, config) {
  const clientId = settingValue(setting, 'googleClientId', config.GOOGLE_CLIENT_ID);
  const clientSecret = settingValue(setting, 'googleClientSecret', config.GOOGLE_CLIENT_SECRET);
  return {
    clientId, clientSecret, redirectUri: config.GOOGLE_REDIRECT_URI,
    clientIdOverridden: Boolean(clean(setting?.googleClientId)),
    clientSecretOverridden: Boolean(clean(setting?.googleClientSecret)),
  };
}

export function resendCredentials(setting, config) {
  const apiKey = settingValue(setting, 'resendApiKey', config.BREVO_API_KEY);
  const fromEmail = settingValue(setting, 'resendFromEmail', config.BREVO_FROM_EMAIL);
  return {
    apiKey, fromEmail,
    apiKeyOverridden: Boolean(clean(setting?.resendApiKey)),
    fromEmailOverridden: Boolean(clean(setting?.resendFromEmail)),
  };
}

export function calcomCredentials(setting, config) {
  const apiKey = settingValue(setting, 'calcomApiKey', config.CALCOM_API_KEY);
  const eventTypeId = settingValue(setting, 'calcomEventTypeId', config.CALCOM_EVENT_TYPE_ID);
  return {
    apiKey, eventTypeId,
    apiKeyOverridden: Boolean(clean(setting?.calcomApiKey)),
    eventTypeIdOverridden: Boolean(clean(setting?.calcomEventTypeId)),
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
  leaflet: { key: 'leaflet', credentials: () => ({}), required: [] },
  resend: { key: 'resend', credentials: resendCredentials, required: ['apiKey', 'fromEmail'] },
  recaptcha: { key: 'recaptcha', credentials: recaptchaCredentials, required: ['siteKey', 'secretKey'] },
  calcom: { key: 'calcom', credentials: calcomCredentials, required: ['apiKey'] },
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
  const secretKey = settingValue(setting, 'recaptchaSecretKey', config.RECAPTCHA_SECRET_KEY);
  return {
    siteKey, secretKey,
    siteKeyOverridden: Boolean(clean(setting?.recaptchaSiteKey)),
    secretKeyOverridden: Boolean(clean(setting?.recaptchaSecretKey)),
  };
}

export const googleConfigured = credentials => integrationConfigured('google', credentials);
export const recoveryConfigured = credentials => integrationConfigured('resend', credentials);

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
function credentialUpdate(fields, admin) {
  const set = { updatedAt: new Date(), updatedBy: admin._id };
  const unset = {};
  for (const [field, value] of Object.entries(fields)) {
    if (value === undefined) continue;
    const cleaned = clean(value);
    if (cleaned) set[field] = cleaned;
    else unset[field] = 1;
  }
  const update = { $set: set, $setOnInsert: { enabled: true } };
  if (Object.keys(unset).length) update.$unset = unset;
  return update;
}

export async function setIntegrationCredentials(models, key, fields, admin) {
  return models.integration_settings.findOneAndUpdate({ key }, credentialUpdate(fields, admin),
    { upsert: true, new: true }).lean();
}

export async function setIntegration(models, key, enabled, admin) {
  const session = await models.integration_settings.db.startSession();
  try {
    await session.withTransaction(async () => {
      const previous = await models.integration_settings.findOne({ key }).session(session).lean();
      const previousEnabled = previous?.enabled !== false;
      if (previousEnabled === enabled) return;
      const changedAt = new Date();
      await models.integration_settings.findOneAndUpdate({ key },
        { $set: { enabled, updatedAt: changedAt, updatedBy: admin._id } }, { upsert: true, session });
      await models.integration_audit.create([{
        key, previousEnabled, enabled, changedAt, changedBy: admin._id,
        changedByName: [admin.profile?.firstName, admin.profile?.lastName].filter(Boolean).join(' ') || admin.email,
        changedByEmail: admin.email,
      }], { session });
    });
  } finally {
    await session.endSession();
  }
}
