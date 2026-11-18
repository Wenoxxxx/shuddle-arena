import { createHash, randomInt } from 'node:crypto';
import bcrypt from 'bcrypt';
import { fail } from '../utils/http.js';
import { buildOtpEmailHtml, sendBrevoEmail } from './brevo.js';
import { integrationEnabled, recoveryConfigured, resendSettings } from './integrations.js';

const hashToken = token => createHash('sha256').update(token).digest('hex');

export function passwordRecovery(models, config) {
  return {
    request: async (req, res) => {
      const { credentials } = await resendSettings(models, config);
      if (!recoveryConfigured(credentials) || !await integrationEnabled(models, 'resend')) {
        fail(503, 'INTEGRATION_UNAVAILABLE', 'Password recovery is currently unavailable or under maintenance.');
      }
      const user = await models.users.findOne({ email: req.input.email, status: 'active', managed: { $ne: true } });
      if (user) {
        const recent = await models.password_resets.findOne({ userId: user._id, createdAt: { $gt: new Date(Date.now() - 60000) } });
        if (!recent) {
          const code = String(randomInt(0, 1000000)).padStart(6, '0');
          const record = await models.password_resets.create({ userId: user._id, tokenHash: hashToken(code),
            expiresAt: new Date(Date.now() + 15 * 60000) });
          try {
            await sendBrevoEmail(credentials, {
              to: user.email,
              subject: 'Your Shuddle Arena password reset code',
              textContent: `Your password reset code is ${code}. It expires in 15 minutes. If you did not request this, ignore this message.`,
              htmlContent: buildOtpEmailHtml({ heading: 'Reset your password', description: 'Use this code to securely reset your Shuddle Arena password.', code, expiresIn: '15 minutes' }),
            });
          } catch {
            await models.password_resets.deleteOne({ _id: record._id });
            fail(503, 'DELIVERY_FAILED', 'Password recovery is temporarily unavailable.');
          }
        }
      }
      res.json({ data: { sent: true } });
    },
    reset: async (req, res) => {
      const hash = hashToken(req.input.token);
      const record = await models.password_resets.findOneAndUpdate(
        { tokenHash: hash, expiresAt: { $gt: new Date() }, usedAt: { $exists: false } },
        { $set: { usedAt: new Date() } }, { new: false },
      );
      if (!record) fail(400, 'INVALID_RESET', 'This reset code is invalid or expired.');
      const passwordHash = await bcrypt.hash(req.input.password, config.BCRYPT_ROUNDS);
      await models.users.updateOne({ _id: record.userId, status: 'active' },
        { $set: { passwordHash, passwordSetAt: new Date() } });
      res.json({ data: { updated: true } });
    },
  };
}
