const clean = value => typeof value === 'string' ? value.trim() : '';

export const maskSecret = value => {
  const secret = clean(value);
  if (!secret) return '';
  return secret.length <= 4 ? '••••' : `••••${secret.slice(-4)}`;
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
  const apiKey = settingValue(setting, 'resendApiKey', config.RESEND_API_KEY);
  const fromEmail = settingValue(setting, 'resendFromEmail', config.RESEND_FROM_EMAIL);
  return {
    apiKey, fromEmail,
    apiKeyOverridden: Boolean(clean(setting?.resendApiKey)),
    fromEmailOverridden: Boolean(clean(setting?.resendFromEmail)),
  };
}

export const googleConfigured = credentials => Boolean(credentials.clientId && credentials.clientSecret);
export const recoveryConfigured = credentials => Boolean(credentials.apiKey && credentials.fromEmail);

export async function integrationEnabled(models, key) {
  const setting = await models.integration_settings.findOne({ key }).lean();
  return setting?.enabled !== false;
}

export async function googleSettings(models, config) {
  const setting = await models.integration_settings.findOne({ key: 'google_auth' }).lean();
  return { setting, credentials: googleCredentials(setting, config) };
}

export async function resendSettings(models, config) {
  const setting = await models.integration_settings.findOne({ key: 'resend' }).lean();
  return { setting, credentials: resendCredentials(setting, config) };
}

export async function resendEnabled(models, config) {
  const { credentials } = await resendSettings(models, config);
  return recoveryConfigured(credentials) && integrationEnabled(models, 'resend');
}

export async function googleEnabled(models, config) {
  const { credentials } = await googleSettings(models, config);
  return googleConfigured(credentials) && integrationEnabled(models, 'google_auth');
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
