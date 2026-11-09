import { createHash, randomInt, timingSafeEqual } from 'node:crypto';
import { fail } from '../utils/http.js';
import { sessionCall } from './auth.js';
import { sendBrevoEmail } from './brevo.js';
import { recoveryConfigured, resendSettings } from './integrations.js';

const OTP_TTL_MS = 10 * 60000;
const STAGE_TTL_MS = 5 * 60000;
const APPROVAL_TTL_MS = 5 * 60000;
const MAX_ATTEMPTS = 5;
const hash = value => createHash('sha256').update(value).digest('hex');

function equals(left, right) {
  const a = Buffer.from(String(left));
  const b = Buffer.from(String(right));
  return a.length === b.length && timingSafeEqual(a, b);
}

function maskEmail(value) {
  const [local, domain] = value.split('@');
  return domain ? `${local.slice(0, 1)}***@${domain}` : 'the configured admin email';
}

/** Two-step superadmin confirmation: emailed OTP first, then the admin PIN from SU_PIN. */
export function integrationConfirmation(models, config) {
  const requestOtp = async (req, res) => {
    if (!String(config.SU_PIN ?? '').trim()) fail(503, 'CONFIRMATION_UNAVAILABLE', 'Set SU_PIN on the server before changing integrations.');
    const { credentials } = await resendSettings(models, config);
    // shortcut: confirmation mail ignores the Brevo maintenance toggle so a disabled mail integration can be re-enabled; revisit if all outbound mail must honor it.
    if (!recoveryConfigured(credentials)) {
      fail(503, 'CONFIRMATION_UNAVAILABLE', 'Configure the Brevo API key and sender before changing integrations.');
    }
    const recipient = String(config.SU_EMAIL ?? '').trim() || req.user.email;
    const code = String(randomInt(0, 1000000)).padStart(6, '0');
    req.session.integrationOtp = {
      hash: hash(code), expiresAt: Date.now() + OTP_TTL_MS,
      attempts: 0, userId: String(req.user._id),
    };
    delete req.session.integrationStage;
    try {
      await sendBrevoEmail(credentials, {
        to: recipient,
        subject: 'Confirm Shuddle Arena integration change',
        textContent: `Your integration settings confirmation code is ${code}. It expires in 10 minutes. If you did not request this, ignore this message.`,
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
    req.session.integrationStage = { userId: String(req.user._id), expiresAt: Date.now() + STAGE_TTL_MS };
    await sessionCall(req.session, 'save');
    res.json({ data: { verified: true } });
  };

  const verifyPin = async (req, res) => {
    const stage = req.session.integrationStage;
    if (!stage || stage.userId !== String(req.user._id) || stage.expiresAt < Date.now()) {
      delete req.session.integrationStage;
      fail(403, 'CONFIRMATION_REQUIRED', 'Enter the email code first.');
    }
    const pin = String(config.SU_PIN ?? '').trim();
    if (!pin) fail(503, 'CONFIRMATION_UNAVAILABLE', 'Set SU_PIN on the server before changing integrations.');
    // A wrong PIN burns the email step, so every guess needs a fresh emailed code.
    delete req.session.integrationStage;
    if (!equals(req.input.pin.trim(), pin)) {
      await sessionCall(req.session, 'save');
      fail(403, 'INVALID_PIN', 'The admin PIN is incorrect. Request a new email code.');
    }
    req.session.integrationApproval = { userId: String(req.user._id), expiresAt: Date.now() + APPROVAL_TTL_MS };
    await sessionCall(req.session, 'save');
    res.json({ data: { confirmed: true } });
  };

  const requireApproval = (req, _res, next) => {
    consumeApproval(req);
    next();
  };

  return { requestOtp, verifyOtp, verifyPin, requireApproval };
}

export function adminPinMatches(config, value) {
  const pin = String(config.SU_PIN ?? '').trim();
  if (!pin) fail(503, 'CONFIRMATION_UNAVAILABLE', 'Set SU_PIN on the server before changing roles.');
  return equals(String(value).trim(), pin);
}

/** A PIN-only approval for direct staff grants; one approval authorizes one role change. */
export function consumeRoleApproval(req) {
  const approval = req.session.roleApproval;
  if (!approval || approval.userId !== String(req.user._id) || approval.expiresAt < Date.now()) {
    fail(403, 'CONFIRMATION_REQUIRED', 'Confirm this staff grant with the admin PIN first.');
  }
  delete req.session.roleApproval;
}

/** One confirmation authorizes one mutation, including requests that later fail validation. */
export function consumeApproval(req) {
  const approval = req.session.integrationApproval;
  if (!approval || approval.userId !== String(req.user._id) || approval.expiresAt < Date.now()) {
    fail(403, 'CONFIRMATION_REQUIRED', 'Confirm this change with the email code and admin PIN first.');
  }
  delete req.session.integrationApproval;
}
