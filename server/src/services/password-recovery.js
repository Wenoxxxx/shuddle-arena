import { createHash, randomInt } from 'node:crypto';
import bcrypt from 'bcrypt';
import { fail } from '../utils/http.js';
import { integrationEnabled, recoveryConfigured, resendSettings } from './integrations.js';

const hashToken = token => createHash('sha256').update(token).digest('hex');

function brevoSender(value) {
  const match = value.match(/^(.*?)\s*<([^>]+)>$/);
  return match ? { name: match[1].trim(), email: match[2].trim() } : { email: value };
}

export function passwordRecovery(models, config) {
  return {
    request: async (req, res) => {
      const { credentials } = await resendSettings(models, config);
      if (!recoveryConfigured(credentials) || !await integrationEnabled(models, 'resend')) {
        fail(503, 'INTEGRATION_UNAVAILABLE', 'Password recovery is currently unavailable or under maintenance.');
      }
      const user = await models.users.findOne({ email: req.input.email, status: 'active' });
      if (user) {
        const recent = await models.password_resets.findOne({ userId: user._id, createdAt: { $gt: new Date(Date.now() - 60000) } });
        if (!recent) {
          const code = String(randomInt(0, 1000000)).padStart(6, '0');
          const record = await models.password_resets.create({ userId: user._id, tokenHash: hashToken(code),
            expiresAt: new Date(Date.now() + 15 * 60000) });
          try {
            const response = await fetch('https://api.brevo.com/v3/smtp/email', {
              method: 'POST', signal: AbortSignal.timeout(10000),
              headers: { 'api-key': credentials.apiKey, 'Content-Type': 'application/json' },
              body: JSON.stringify({ sender: brevoSender(credentials.fromEmail), to: [{ email: user.email }],
                subject: 'Your Shuddle Arena password reset code',
                textContent: `Your password reset code is ${code}. It expires in 15 minutes. If you did not request this, ignore this message.` }),
            });
            if (!response.ok) throw new Error('Brevo rejected message');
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
