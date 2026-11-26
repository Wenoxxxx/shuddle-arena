import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import mongoose from 'mongoose';
import { recordActivity } from './activity.js';
import { deliverTournamentEmail } from './tournament-mail.js';

/** "I can't access my old account" (new-changes.md Part 3). */
export const RECOVERY_DECISION_REASONS = {
  identity_mismatch: 'Name and birthdate do not match any verified account',
  id_unclear: 'ID photo unclear or does not match the name',
  insufficient_evidence: 'Insufficient evidence to transfer the account',
  duplicate_request: 'Duplicate of an earlier request',
  other: 'Other',
};
export const RECOVERY_HOLD_HOURS = 48;
export const RECOVERY_REQUESTS_PER_DAY = 3;

const hashToken = token => createHash('sha256').update(token).digest('hex');

function objectionBody(requestId, oldEmail, holdUntil) {
  return `${requestId}.${oldEmail}.${new Date(holdUntil).getTime()}`;
}

export function signObjectionToken(config, { requestId, oldEmail, holdUntil }) {
  const body = objectionBody(requestId, oldEmail, holdUntil);
  const signature = createHmac('sha256', config.SESSION_SECRET).update(body).digest('base64url');
  return `${body}.${signature}`;
}

export function verifyObjectionToken(config, { requestId, oldEmail, holdUntil, token }) {
  if (!token || !holdUntil) return false;
  const parts = String(token).split('.');
  if (parts.length < 4) return false;
  const signature = parts.pop();
  const body = parts.join('.');
  const [tokenRequest, ...rest] = parts;
  const tokenHold = rest.pop();
  const tokenEmail = rest.join('.');
  if (tokenRequest !== String(requestId) || tokenEmail !== oldEmail) return false;
  if (Number(tokenHold) !== new Date(holdUntil).getTime()) return false;
  const expected = createHmac('sha256', config.SESSION_SECRET).update(body).digest('base64url');
  const left = Buffer.from(signature);
  const right = Buffer.from(expected);
  return left.length === right.length && timingSafeEqual(left, right);
}

export function recoveryRequestView(row) {
  return {
    id: String(row._id),
    status: row.status,
    firstName: row.firstName ?? '', lastName: row.lastName ?? '',
    birthdate: row.birthdate ?? null, note: row.note ?? '',
    createdAt: row.createdAt ?? null, decidedAt: row.decidedAt ?? null,
    holdUntil: row.holdUntil ?? null, appliedAt: row.appliedAt ?? null,
    reason: row.decisionReason ?? '', reasonLabel: RECOVERY_DECISION_REASONS[row.decisionReason] ?? '',
    decisionNote: row.decisionNote ?? '', flagged: row.flagged === true,
  };
}

async function notifySuperadmins(models, { title, message }) {
  const admins = await models.users.find({ roles: 'superadmin', status: { $ne: 'deleted' } }).select('_id').lean();
  if (!admins.length) return;
  await models.notifications.create(admins.map(admin => ({
    userId: admin._id, type: 'system', channel: 'in_app', title, message,
    related: {}, actionUrl: '/superadmin/recovery', createdAt: new Date(),
  })));
}

/** Apply approved requests whose 48-hour hold has passed. Safe to run repeatedly. */
export async function runRecoveryJobs({ models, connection, config, now = new Date() }) {
  const due = await models.account_recovery_requests.find({
    status: 'approved_hold', holdUntil: { $lte: now },
  }).limit(20).lean();
  let applied = 0;
  for (const request of due) {
    const updated = await models.account_recovery_requests.findOneAndUpdate(
      { _id: request._id, status: 'approved_hold', holdUntil: { $lte: new Date() } },
      { $set: { status: 'applied', appliedAt: new Date() } },
      { new: true },
    );
    if (!updated) continue;
    const oldUser = await models.users.findById(updated.matchedUserId).lean();
    if (!oldUser || oldUser.status === 'deleted') {
      await models.account_recovery_requests.updateOne({ _id: updated._id }, { $set: { status: 'cancelled', decisionNote: 'Old account no longer available' } });
      continue;
    }
    const setPasswordToken = randomBytes(32).toString('hex');
    await applyRecovery(models, connection, updated, oldUser, setPasswordToken, config);
    applied += 1;
  }
  return { applied };
}

async function applyRecovery(models, connection, updated, oldUser, setPasswordToken, config) {
  const now = new Date();
  await connection.transaction(async session => {
    // Free the new email and Google link first: the new account is removed and both are released.
    const requester = await models.users.findById(updated.requesterId).select('googleId').session(session).lean();
    await models.users.updateOne({ _id: updated.requesterId }, {
      $set: { status: 'deleted', email: `removed+${updated.requesterId}@removed.invalid` },
      $unset: { googleId: 1 },
    }, { session });
    // The Google sign-in used for the new account now opens the recovered one; left on the deleted account it fails.
    await models.users.updateOne({ _id: oldUser._id }, {
      $set: { email: updated.newEmail, emailVerifiedAt: now, ...(requester?.googleId ? { googleId: requester.googleId } : {}) },
      $unset: { passwordHash: 1, passwordSetAt: 1, ...(requester?.googleId ? {} : { googleId: 1 }) },
    }, { session });
    await connection.db.collection('sessions').deleteMany({ session: { $regex: `"userId":"${String(oldUser._id)}"` } }, { session });
    await models.password_resets.create([{
      userId: oldUser._id, tokenHash: hashToken(setPasswordToken), expiresAt: new Date(now.getTime() + 24 * 3600000),
    }], { session });
  });
  await deliverTournamentEmail(models, config, {
    to: updated.newEmail,
    subject: 'Your account is ready — set a new password',
    textContent: [
      `Your account recovery was approved and the 48-hour hold has passed.`,
      '',
      `Sign in with ${updated.newEmail} after setting a new password here (works once, expires in 24 hours):`,
      `${config.CORS_ORIGIN ?? ''}/auth/reset-password?token=${setPasswordToken}`,
      '',
      `Your entries and history stayed on your account. If this was not you, contact support immediately.`,
    ].join('\n'),
  });
  recordActivity(models, {
    actorId: null, targetId: oldUser._id, targetType: 'account_recovery',
    action: 'recovery_applied', reason: `Email moved to ${updated.newEmail}; sessions and password cleared`,
  });
}

export async function sendObjectionNotice({ models, config, request, oldEmail }) {
  const token = signObjectionToken(config, { requestId: String(request._id), oldEmail, holdUntil: request.holdUntil });
  const url = `${config.CORS_ORIGIN ?? ''}/auth/recovery/objection/${request._id}?token=${encodeURIComponent(token)}`;
  await deliverTournamentEmail(models, config, {
    to: oldEmail,
    subject: 'Account recovery requested on your account',
    textContent: [
      `Someone requested to take over the account with this email address by account recovery.`,
      `If that was you, ignore this message: the transfer proceeds after a 48-hour hold.`,
      `If that was NOT you, cancel it immediately with this one-time link (works until the hold ends):`,
      url,
      ``,
      `Cancelling flags the request for Super Admin review.`,
    ].join('\n'),
  });
  return { url, token };
}

export { notifySuperadmins };

const RECOVERY_BUCKET = 'recovery_ids';
const recoveryBucket = connection => new mongoose.mongo.GridFSBucket(connection.db, { bucketName: RECOVERY_BUCKET });

function streamUpload(target, buffer) {
  return new Promise((resolve, reject) => {
    target.end(buffer, error => error ? reject(error) : resolve());
  });
}

export async function storeRecoveryId({ connection, file }) {
  const upload = recoveryBucket(connection).openUploadStream(file.originalname || 'valid_id', {
    metadata: { kind: 'recovery_identification' },
  });
  await streamUpload(upload, file.buffer);
  return {
    fileId: upload.id, contentType: file.mimetype, size: file.size,
    originalName: file.originalname || '', uploadedAt: new Date(),
  };
}

export function openRecoveryIdStream(connection, fileId) {
  return recoveryBucket(connection).openDownloadStream(fileId);
}

export async function removeRecoveryId(connection, fileId) {
  if (!fileId) return;
  try {
    await recoveryBucket(connection).delete(fileId);
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error;
  }
}
