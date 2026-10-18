export const googleConfigured = config => Boolean(config.GOOGLE_CLIENT_ID && config.GOOGLE_CLIENT_SECRET);
export const recoveryConfigured = config => Boolean(config.RESEND_API_KEY && config.RESEND_FROM_EMAIL);

export async function integrationEnabled(models, key) {
  const setting = await models.integration_settings.findOne({ key }).lean();
  return setting?.enabled !== false;
}

export const resendEnabled = (models, config) => recoveryConfigured(config) && integrationEnabled(models, 'resend');

export async function googleEnabled(models, config) {
  if (!googleConfigured(config)) return false;
  return integrationEnabled(models, 'google_auth');
}

export const googleOnlyAccounts = models => models.users.countDocuments({
  googleId: { $exists: true }, passwordSetAt: { $exists: false }, status: 'active',
});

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
