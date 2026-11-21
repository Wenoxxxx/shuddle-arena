import { createHash, randomInt } from 'node:crypto';
import { fail } from '../utils/http.js';
import { buildOtpEmailHtml, sendBrevoEmail } from './brevo.js';
import { integrationEnabled, recoveryConfigured, resendSettings } from './integrations.js';

const hashCode = code => createHash('sha256').update(code).digest('hex');
const MAX_ATTEMPTS = 5;

/** Email OTP for password signups and for a signed-in Google-only account setting its first password; only enforced while Brevo email is configured and enabled. */
export function signupVerification(models, config) {
  const mailer = async () => {
    const { credentials } = await resendSettings(models, config);
    return recoveryConfigured(credentials) && await integrationEnabled(models, 'resend') ? credentials : null;
  };
  return {
    /** True while signups must verify their email with a code. */
    enabled: async () => Boolean(await mailer()),
    /**
     * Email a fresh 6-digit code; returns `{ required: false }` when email delivery is off.
     * `existingAccount` is for a signed-in account adding a password, so the email-taken check and signup wording do not apply.
     */
    requestCode: async (email, { existingAccount = false } = {}) => {
      // shortcut: signups skip verification while email is off, enforce it always once email is mandatory for launch.
      const credentials = await mailer();
      if (!credentials) return { required: false };
      if (!existingAccount && await models.users.exists({ email })) fail(409, 'CONFLICT', 'An account with this email already exists.');
      if (await models.email_verifications.exists({ email, createdAt: { $gt: new Date(Date.now() - 60000) } })) {
        fail(429, 'TOO_SOON', 'Wait a minute before requesting another code.');
      }
      const code = String(randomInt(0, 1000000)).padStart(6, '0');
      await models.email_verifications.deleteMany({ email });
      const record = await models.email_verifications.create({ email, codeHash: hashCode(code),
        expiresAt: new Date(Date.now() + 15 * 60000), attempts: 0 });
      try {
        await sendBrevoEmail(credentials, existingAccount ? {
          to: email,
          subject: 'Your Shuddle Arena password code',
          textContent: `Your code to set a password is ${code}. It expires in 15 minutes. If you did not ask to set a password, ignore this message and your account stays as it is.`,
          htmlContent: buildOtpEmailHtml({ heading: 'Set your password', description: 'Use this code to add a password to your Shuddle Arena account.', code, expiresIn: '15 minutes' }),
        } : {
          to: email,
          subject: 'Your Shuddle Arena verification code',
          textContent: `Your verification code is ${code}. It expires in 15 minutes. If you did not sign up, ignore this message.`,
          htmlContent: buildOtpEmailHtml({ heading: 'Verify your email', description: 'Use this code to finish creating your Shuddle Arena account.', code, expiresIn: '15 minutes' }),
        });
      } catch {
        await models.email_verifications.deleteOne({ _id: record._id });
        fail(503, 'DELIVERY_FAILED', 'We could not send the code. Please try again later.');
      }
      return { required: true };
    },
    /** Check and burn the code; returns true when the email is now verified, false when verification is off. */
    consume: async (email, code) => {
      if (!await mailer()) {
        if (code) fail(400, 'INVALID_CODE', 'This code is invalid or expired.');
        return false;
      }
      if (!code) fail(400, 'CODE_REQUIRED', 'Enter the 6-digit code we emailed you.');
      // Count the attempt before comparing so parallel guesses cannot exceed the cap.
      const record = await models.email_verifications.findOneAndUpdate(
        { email, expiresAt: { $gt: new Date() }, attempts: { $lt: MAX_ATTEMPTS } },
        { $inc: { attempts: 1 } }, { new: true },
      );
      if (!record || record.codeHash !== hashCode(code)) fail(400, 'INVALID_CODE', 'This code is invalid or expired.');
      await models.email_verifications.deleteOne({ _id: record._id });
      return true;
    },
  };
}
