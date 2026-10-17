export const googleConfigured = config => Boolean(config.GOOGLE_CLIENT_ID && config.GOOGLE_CLIENT_SECRET);
export const recoveryConfigured = config => Boolean(config.RESEND_API_KEY && config.RESEND_FROM_EMAIL);

export async function googleEnabled(models, config) {
  if (!googleConfigured(config)) return false;
  const setting = await models.integration_settings.findOne({ key: 'google_auth' }).lean();
  return setting?.enabled !== false;
}

export const googleOnlyAccounts = models => models.users.countDocuments({
  googleId: { $exists: true }, passwordSetAt: { $exists: false }, status: 'active',
});
