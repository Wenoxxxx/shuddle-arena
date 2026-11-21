import { createHash, randomInt, timingSafeEqual } from 'node:crypto';
import { fail } from '../utils/http.js';
import { sessionCall } from './auth.js';
import { buildOtpEmailHtml, sendBrevoEmail } from './brevo.js';
import { recoveryConfigured, resendSettings } from './integrations.js';

const OTP_TTL_MS = 10 * 60000;
const UNLOCK_TTL_MS = 30 * 60000;
const APPROVAL_TTL_MS = 5 * 60000;
const MAX_ATTEMPTS = 5;
const hash = value => createHash('sha256').update(value).digest('hex');

// Fixed wording per action, so the email matches what is being confirmed; clients pick a key, never the text.
export const CONFIRMATION_PURPOSES = {
  integration: { subject: 'Confirm Shuddle Arena integration change', heading: 'Confirm this change', action: 'confirm an integration settings change' },
  integration_reset: { subject: 'Confirm Shuddle Arena integration reset', heading: 'Confirm this reset', action: 'reset the integration settings to the server defaults' },
  account_deletion: { subject: 'Confirm Shuddle Arena account deletion', heading: 'Confirm account deletion', action: 'confirm deleting a user account' },
  grant_superadmin: { subject: 'Confirm Shuddle Arena superadmin access', heading: 'Confirm superadmin access', action: 'confirm granting superadmin access to an account' },
  grant_staff: { subject: 'Confirm Shuddle Arena staff access', heading: 'Confirm staff access', action: 'confirm granting staff access to an account' },
};

function equals(left, right) {
  const a = Buffer.from(String(left));
  const b = Buffer.from(String(right));
  return a.length === b.length && timingSafeEqual(a, b);
}

function maskEmail(value) {
  const [local, domain] = value.split('@');
  return domain ? `${local.slice(0, 1)}***@${domain}` : 'the configured admin email';
}

/** Superadmin confirmation: one emailed OTP unlocks the session, then each change needs only the admin PIN from SU_PIN. */
export function integrationConfirmation(models, config) {
  const requestOtp = async (req, res) => {
    if (!String(config.SU_PIN ?? '').trim()) fail(503, 'CONFIRMATION_UNAVAILABLE', 'Set SU_PIN on the server before changing integrations.');
    // force: a reset to defaults always needs its own fresh emailed code, even inside an unlocked session.
    const forReset = req.input?.force === true;
    const purpose = CONFIRMATION_PURPOSES[req.input?.purpose ?? (forReset ? 'integration_reset' : 'integration')];
    if (!forReset && unlocked(req)) return res.json({ data: { unlocked: true } });
    const { credentials } = await resendSettings(models, config);
    // shortcut: confirmation mail ignores the Brevo maintenance toggle so a disabled mail integration can be re-enabled; revisit if all outbound mail must honor it.
    if (!recoveryConfigured(credentials)) {
      fail(503, 'CONFIRMATION_UNAVAILABLE', 'Configure the Brevo API key and sender before changing integrations.');
    }
    const recipient = String(config.SU_EMAIL ?? '').trim() || req.user.email;
    const code = String(randomInt(0, 1000000)).padStart(6, '0');
    req.session.integrationOtp = {
      hash: hash(code), expiresAt: Date.now() + OTP_TTL_MS,
      attempts: 0, userId: String(req.user._id), forReset,
    };
    if (!forReset) delete req.session.integrationUnlock;
    try {
      await sendBrevoEmail(credentials, {
        to: recipient,
        subject: purpose.subject,
        textContent: `Use the code ${code} to ${purpose.action} in Shuddle Arena. It expires in 10 minutes. If you did not request this, ignore this message.`,
        htmlContent: buildOtpEmailHtml({ heading: purpose.heading, description: `Use this code to ${purpose.action} in Shuddle Arena.`, code, expiresIn: '10 minutes' }),
      });
    } catch {
      delete req.session.integrationOtp;
      await sessionCall(req.session, 'save');
      fail(503, 'DELIVERY_FAILED', 'Could not send the confirmation code.');
    }
    await sessionCall(req.session, 'save');
    res.json({ data: { sent: true, email: maskEmail(recipient) } });
  };

  const verifyOtp = async (req, res) => {
    const otp = req.session.integrationOtp;
    if (!otp || otp.userId !== String(req.user._id) || otp.expiresAt < Date.now()) {
      delete req.session.integrationOtp;
      fail(400, 'INVALID_OTP', 'The confirmation code is invalid or expired.');
    }
    otp.attempts += 1;
    if (otp.attempts > MAX_ATTEMPTS) {
      delete req.session.integrationOtp;
      await sessionCall(req.session, 'save');
      fail(429, 'OTP_ATTEMPTS_EXCEEDED', 'Too many incorrect codes. Request a new one.');
    }
    if (!equals(hash(req.input.code), otp.hash)) {
      await sessionCall(req.session, 'save');
      fail(400, 'INVALID_OTP', 'The confirmation code is invalid or expired.');
    }
    delete req.session.integrationOtp;
    req.session.integrationUnlock = { userId: String(req.user._id), expiresAt: Date.now() + UNLOCK_TTL_MS, pinAttempts: 0, forReset: otp.forReset === true };
    await sessionCall(req.session, 'save');
    res.json({ data: { verified: true } });
  };

  const verifyPin = async (req, res) => {
    if (!unlocked(req)) {
      delete req.session.integrationUnlock;
      fail(403, 'CONFIRMATION_REQUIRED', 'Enter the email code first.');
    }
    const pin = String(config.SU_PIN ?? '').trim();
    if (!pin) fail(503, 'CONFIRMATION_UNAVAILABLE', 'Set SU_PIN on the server before changing integrations.');
    if (!equals(req.input.pin.trim(), pin)) {
      // Wrong PINs count across the whole unlock window; too many forces a fresh emailed code.
      const unlock = req.session.integrationUnlock;
      unlock.pinAttempts += 1;
      const exhausted = unlock.pinAttempts >= MAX_ATTEMPTS;
      if (exhausted) delete req.session.integrationUnlock;
      await sessionCall(req.session, 'save');
      if (exhausted) fail(403, 'CONFIRMATION_REQUIRED', 'Too many incorrect PINs. Verify with a new email code.');
      fail(403, 'INVALID_PIN', 'The admin PIN is incorrect.');
    }
    const unlock = req.session.integrationUnlock;
    req.session.integrationApproval = { userId: String(req.user._id), expiresAt: Date.now() + APPROVAL_TTL_MS, forReset: unlock.forReset === true };
    unlock.forReset = false;
    await sessionCall(req.session, 'save');
    res.json({ data: { confirmed: true } });
  };

  const requireApproval = (req, _res, next) => {
    consumeApproval(req);
    next();
  };

  const requireResetApproval = (req, _res, next) => {
    const forReset = req.session.integrationApproval?.forReset === true;
    consumeApproval(req);
    if (!forReset) fail(403, 'CONFIRMATION_REQUIRED', 'Resetting to defaults needs a new email code and the admin PIN.');
    next();
  };

  return { requestOtp, verifyOtp, verifyPin, requireApproval, requireResetApproval };
}

function unlocked(req) {
  const unlock = req.session.integrationUnlock;
  return Boolean(unlock && unlock.userId === String(req.user._id) && unlock.expiresAt >= Date.now());
}

/** One confirmation authorizes one mutation, including requests that later fail validation. */
export function consumeApproval(req) {
  const approval = req.session.integrationApproval;
  if (!approval || approval.userId !== String(req.user._id) || approval.expiresAt < Date.now()) {
    fail(403, 'CONFIRMATION_REQUIRED', 'Confirm this change with the email code and admin PIN first.');
  }
  delete req.session.integrationApproval;
}
