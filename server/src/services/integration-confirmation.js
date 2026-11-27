import { createHash, randomInt, timingSafeEqual } from 'node:crypto';
import bcrypt from 'bcrypt';
import { fail } from '../utils/http.js';
import { sessionCall } from './auth.js';
import { buildOtpEmailHtml, sendBrevoEmail } from './brevo.js';
import { recoveryConfigured, resendSettings } from './integrations.js';

const OTP_TTL_MS = 10 * 60000;
const UNLOCK_TTL_MS = 30 * 60000;
const APPROVAL_TTL_MS = 5 * 60000;
const MAX_ATTEMPTS = 5;
const PIN_LOCK_MS = 15 * 60000;
const hash = value => createHash('sha256').update(value).digest('hex');

// Fixed wording per action, so the email matches what is being confirmed; clients pick a key, never the text.
export const CONFIRMATION_PURPOSES = {
  integration: { subject: 'Confirm Shuddle Arena integration change', heading: 'Confirm this change', action: 'confirm an integration settings change' },
  integration_reset: { subject: 'Confirm Shuddle Arena integration reset', heading: 'Confirm this reset', action: 'reset the integration settings to the server defaults' },
  account_deletion: { subject: 'Confirm Shuddle Arena account deletion', heading: 'Confirm account deletion', action: 'confirm deleting a user account' },
  grant_superadmin: { subject: 'Confirm Shuddle Arena superadmin access', heading: 'Confirm superadmin access', action: 'confirm granting superadmin access to an account' },
  grant_staff: { subject: 'Confirm Shuddle Arena staff access', heading: 'Confirm staff access', action: 'confirm granting staff access to an account' },
  admin_pin: { subject: 'Set your Shuddle Arena admin PIN', heading: 'Set your admin PIN', action: 'create or reset your superadmin PIN' },
};

function equals(left, right) {
  const a = Buffer.from(String(left));
  const b = Buffer.from(String(right));
  return a.length === b.length && timingSafeEqual(a, b);
}

function maskEmail(value) {
  const [local, domain] = value.split('@');
  return domain ? `${local.slice(0, 1)}***@${domain}` : 'your email';
}

const pinOf = async (models, userId) => (await models.users.findById(userId).select('+adminPin').lean())?.adminPin ?? null;

/**
 * Superadmin confirmation: one OTP emailed to the signed-in admin unlocks the session, then each change needs
 * that admin's own PIN. Each superadmin creates their PIN after an emailed code (purpose admin_pin).
 */
export function integrationConfirmation(models, config) {
  const audit = (req, action, reason) => models.admin_audit.create({
    actorId: req.user._id, targetId: req.user._id, targetType: 'user', action, reason,
  });

  const requestOtp = async (req, res) => {
    // force: a reset to defaults always needs its own fresh emailed code, even inside an unlocked session.
    const forReset = req.input?.force === true;
    const purposeKey = req.input?.purpose ?? (forReset ? 'integration_reset' : 'integration');
    const purpose = CONFIRMATION_PURPOSES[purposeKey];
    // Creating or resetting the PIN always proves the inbox again, even inside an unlocked session.
    const forPin = purposeKey === 'admin_pin';
    if (!forReset && !forPin && unlocked(req)) return res.json({ data: { unlocked: true } });
    const { credentials } = await resendSettings(models, config);
    // shortcut: confirmation mail ignores the Brevo maintenance toggle so a disabled mail integration can be re-enabled; revisit if all outbound mail must honor it.
    if (!recoveryConfigured(credentials)) {
      fail(503, 'CONFIRMATION_UNAVAILABLE', 'Configure the Brevo API key and sender before changing integrations.');
    }
    const recipient = req.user.email;
    const code = String(randomInt(0, 1000000)).padStart(6, '0');
    req.session.integrationOtp = {
      hash: hash(code), expiresAt: Date.now() + OTP_TTL_MS,
      attempts: 0, userId: String(req.user._id), forReset, forPin,
    };
    if (!forReset && !forPin) delete req.session.integrationUnlock;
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
    if (otp.forPin) {
      req.session.adminPinGrant = { userId: String(req.user._id), expiresAt: Date.now() + OTP_TTL_MS };
    } else {
      req.session.integrationUnlock = { userId: String(req.user._id), expiresAt: Date.now() + UNLOCK_TTL_MS, forReset: otp.forReset === true };
    }
    await sessionCall(req.session, 'save');
    res.json({ data: { verified: true } });
  };

  const verifyPin = async (req, res) => {
    if (!unlocked(req)) {
      delete req.session.integrationUnlock;
      fail(403, 'CONFIRMATION_REQUIRED', 'Enter the email code first.');
    }
    const pin = await pinOf(models, req.user._id);
    if (!pin?.hash) fail(409, 'ADMIN_PIN_NOT_SET', 'Create your admin PIN first.');
    if (pin.lockedUntil && pin.lockedUntil > new Date()) {
      fail(429, 'ADMIN_PIN_LOCKED', `Too many incorrect PINs. Try again after ${pin.lockedUntil.toLocaleTimeString('en-PH', { timeZone: 'Asia/Manila', hour: 'numeric', minute: '2-digit' })}.`);
    }
    if (!await bcrypt.compare(req.input.pin, pin.hash)) {
      // Counted on the account, not the session, so signing in again does not reset the count.
      const updated = await models.users.findOneAndUpdate({ _id: req.user._id }, { $inc: { 'adminPin.failedAttempts': 1 } },
        { new: true, projection: { adminPin: 1 } }).lean();
      if ((updated.adminPin.failedAttempts ?? 0) < MAX_ATTEMPTS) fail(403, 'INVALID_PIN', 'The admin PIN is incorrect.');
      await models.users.updateOne({ _id: req.user._id },
        { $set: { 'adminPin.failedAttempts': 0, 'adminPin.lockedUntil': new Date(Date.now() + PIN_LOCK_MS) } });
      await audit(req, 'admin_pin_locked', `Admin PIN locked for 15 minutes after ${MAX_ATTEMPTS} incorrect attempts`);
      delete req.session.integrationUnlock;
      await sessionCall(req.session, 'save');
      fail(429, 'ADMIN_PIN_LOCKED', 'Too many incorrect PINs. Your PIN is locked for 15 minutes; then verify with a new email code.');
    }
    if (pin.failedAttempts || pin.lockedUntil) {
      await models.users.updateOne({ _id: req.user._id }, { $set: { 'adminPin.failedAttempts': 0, 'adminPin.lockedUntil': null } });
    }
    const unlock = req.session.integrationUnlock;
    req.session.integrationApproval = { userId: String(req.user._id), expiresAt: Date.now() + APPROVAL_TTL_MS, forReset: unlock.forReset === true };
    unlock.forReset = false;
    await sessionCall(req.session, 'save');
    res.json({ data: { confirmed: true } });
  };

  const pinStatus = async (req, res) => {
    const pin = await pinOf(models, req.user._id);
    res.json({ data: { configured: Boolean(pin?.hash), setAt: pin?.setAt ?? null } });
  };

  /** Create (first time) or reset this admin's PIN after an admin_pin email code; a reset also needs the account password. */
  const setPin = async (req, res) => {
    const grant = req.session.adminPinGrant;
    if (!grant || grant.userId !== String(req.user._id) || grant.expiresAt < Date.now()) {
      delete req.session.adminPinGrant;
      fail(403, 'CONFIRMATION_REQUIRED', 'Verify the code sent to your email first.');
    }
    const user = await models.users.findById(req.user._id).select('+adminPin +passwordHash').lean();
    const resetting = Boolean(user.adminPin?.hash);
    // A stolen session plus inbox access must not be enough to replace an existing PIN.
    if (resetting && user.passwordHash && !(req.input.password && await bcrypt.compare(req.input.password, user.passwordHash))) {
      fail(400, 'INVALID_PASSWORD', 'Your account password is incorrect.');
    }
    if (resetting && await bcrypt.compare(req.input.pin, user.adminPin.hash)) fail(400, 'SAME_PIN', 'Choose a PIN you are not using now.');
    await models.users.updateOne({ _id: user._id }, { $set: {
      adminPin: { hash: await bcrypt.hash(req.input.pin, config.BCRYPT_ROUNDS), setAt: new Date(), failedAttempts: 0, lockedUntil: null },
    } });
    await audit(req, resetting ? 'admin_pin_reset' : 'admin_pin_created', resetting ? 'Admin PIN reset with an email code and password' : 'Admin PIN created with an email code');
    delete req.session.adminPinGrant;
    delete req.session.integrationApproval;
    await sessionCall(req.session, 'save');
    res.json({ data: { configured: true } });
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

  return { requestOtp, verifyOtp, verifyPin, pinStatus, setPin, requireApproval, requireResetApproval };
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
