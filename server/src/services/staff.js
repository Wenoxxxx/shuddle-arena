import { createHash, randomBytes } from 'node:crypto';
import { fail, sameId } from '../utils/http.js';
import { sendBrevoEmail } from './brevo.js';
import { integrationEnabled, recoveryConfigured, resendSettings } from './integrations.js';

export const INVITE_DAYS = 7;
// Statuses the arena staff lists show; declined, revoked and expired invites are history only.
export const LISTED_STAFF = ['invited', 'active', 'inactive'];

/**
 * Set a user's staff status and keep roles in step: roles holds 'staff' if and only if
 * staff.status is active. Every staff write goes through here; the caller saves the document.
 */
export function setStaffStatus(user, status, fields = {}) {
  const roles = new Set(user.roles);
  if (status === 'active') roles.add('staff');
  else roles.delete('staff');
  // roles needs at least one entry; a former staff-only account falls back to a plain player.
  if (!roles.size) roles.add('player');
  user.roles = [...roles].sort();
  const current = user.staff?.toObject?.() ?? user.staff ?? {};
  user.staff = { ...current, ...fields, status, ...(status === 'active' && !current.joinedAt ? { joinedAt: new Date() } : {}) };
  return user;
}

/** A staff row for the owner and admin lists, keeping the shape the old assignment API returned. */
export function staffRow(user, extraUserFields = {}) {
  return {
    _id: user._id,
    userId: user._id,
    status: user.staff.status,
    createdAt: user.staff.joinedAt ?? user.staff.invitedAt ?? user.createdAt,
    user: { _id: user._id, email: user.email, status: user.status, profile: { firstName: user.profile?.firstName, lastName: user.profile?.lastName, suffix: user.profile?.suffix }, ...extraUserFields },
  };
}

/** The invitation view of a user's staff record, in the old staff_invitations shape. */
export function invitationView(user) {
  const { status, invitedBy, inviteExpiresAt, respondedAt, invitedAt } = user.staff;
  const mapped = { invited: 'pending', active: 'accepted', inactive: 'accepted' }[status] ?? status;
  return { _id: user._id, inviteeId: user._id, invitedBy, status: mapped, expiresAt: inviteExpiresAt, respondedAt, createdAt: invitedAt };
}

/** Open a 7-day staff invitation; an invite that ran out first becomes expired. */
export async function inviteStaff(models, connection, owner, inviteeId) {
  return connection.transaction(async session => {
    const invitee = await models.users.findById(inviteeId).session(session);
    if (!invitee) fail(404, 'NOT_FOUND', 'Resource not found');
    if (invitee.status !== 'active') fail(409, 'CONFLICT', 'Invitee account must be active');
    if (sameId(invitee._id, owner._id)) fail(409, 'CONFLICT', 'Cannot invite yourself');
    const now = new Date();
    if (invitee.staff?.status === 'invited') {
      if (invitee.staff.inviteExpiresAt > now) fail(409, 'CONFLICT', 'Invitation already pending');
      setStaffStatus(invitee, 'expired');
    }
    if (invitee.staff?.status === 'active') fail(409, 'CONFLICT', 'User is already staff');
    setStaffStatus(invitee, 'invited', {
      invitedBy: owner._id, invitedAt: now, inviteExpiresAt: new Date(now.getTime() + INVITE_DAYS * 86400000), respondedAt: null,
    });
    await invitee.save({ session });
    return invitee;
  });
}

/** Accept, decline (invitee) or revoke (arena manager, checked by the caller) a pending invitation. */
export async function respondToInvite(models, connection, actor, inviteeId, status) {
  return connection.transaction(async session => {
    const invitee = await models.users.findById(inviteeId).session(session);
    if (!invitee?.staff) fail(404, 'NOT_FOUND', 'Invitation not found');
    if (status !== 'revoked' && !sameId(invitee._id, actor._id)) fail(403, 'FORBIDDEN', 'Only invitee can respond');
    if (invitee.staff.status !== 'invited') fail(409, 'CONFLICT', 'Invitation is no longer pending');
    const now = new Date();
    if (invitee.staff.inviteExpiresAt <= now) fail(409, 'CONFLICT', 'Invitation expired');
    if (status === 'accepted' && invitee.status !== 'active') fail(409, 'CONFLICT', 'Invitee account is not active');
    setStaffStatus(invitee, status === 'accepted' ? 'active' : status, { respondedAt: now });
    await invitee.save({ session });
    return invitee;
  });
}

/**
 * Create a staff account for a new email and mail it a one-time set-password link.
 * If the email cannot be sent the account is removed again, so a retry starts clean.
 */
/** Whether an emailed staff invite was never taken up, so inviting the same email again resends it. */
export const awaitingSetup = user => Boolean(user.staff?.invitedBy && !user.passwordHash && !user.googleId);

export async function inviteStaffByEmail(models, connection, config, actor, email) {
  const existing = await models.users.findOne({ email }).select('+passwordHash');
  if (existing && !awaitingSetup(existing)) fail(409, 'CONFLICT', 'An account with this email already exists; change its roles instead');
  // Sent through Brevo directly, as password recovery is, so the invite really goes out in development too.
  const { credentials } = await resendSettings(models, config);
  if (!recoveryConfigured(credentials) || !await integrationEnabled(models, 'resend')) {
    fail(503, 'INTEGRATION_UNAVAILABLE', 'Email delivery is not configured or is under maintenance.');
  }
  const token = randomBytes(32).toString('hex');
  const now = new Date();
  const user = existing ? await connection.transaction(async session => {
    // A new link replaces any earlier one, so only the latest email works.
    await models.password_resets.deleteMany({ userId: existing._id }, { session });
    await models.password_resets.create([{ userId: existing._id, tokenHash: createHash('sha256').update(token).digest('hex'), expiresAt: new Date(now.getTime() + 24 * 3600000) }], { session });
    await models.admin_audit.create([{ actorId: actor._id, targetId: existing._id, targetType: 'staff', action: 'staff_invite_resent', reason: `Resent invite to ${email}`, after: existing.staff.status }], { session });
    return existing;
  }) : await connection.transaction(async session => {
    // Names are required by the schema; the staff member replaces these placeholders after signing in.
    const created = setStaffStatus(new models.users({ email, status: 'active', roles: [], profile: { firstName: email.split('@')[0], lastName: 'Staff' } }),
      'active', { invitedBy: actor._id, invitedAt: now });
    await created.save({ session });
    await models.password_resets.create([{ userId: created._id, tokenHash: createHash('sha256').update(token).digest('hex'), expiresAt: new Date(now.getTime() + 24 * 3600000) }], { session });
    await models.admin_audit.create([{ actorId: actor._id, targetId: created._id, targetType: 'staff', action: 'staff_invited', reason: `Invited ${email} by email`, after: 'active' }], { session });
    return created;
  });
  const sent = await sendBrevoEmail(credentials, {
    to: email,
    subject: 'You have been invited to Shuddle Arena staff',
    textContent: [
      'A Shuddle Arena administrator invited you to join the staff.',
      '',
      `Create your password here to activate your account (works once, expires in 24 hours):`,
      `${config.CORS_ORIGIN ?? ''}/auth/reset-password?token=${token}`,
      '',
      `Then sign in with ${email}. If you were not expecting this, ignore this message.`,
    ].join('\n'),
  }).then(() => true, () => false);
  if (!sent && existing) {
    await models.password_resets.deleteMany({ userId: user._id });
    fail(503, 'DELIVERY_FAILED', 'Invitation email could not be sent.');
  }
  if (!sent) {
    await Promise.all([
      models.users.deleteOne({ _id: user._id }),
      models.password_resets.deleteMany({ userId: user._id }),
      models.admin_audit.deleteMany({ targetId: user._id, action: 'staff_invited' }),
    ]);
    fail(503, 'DELIVERY_FAILED', 'Invitation email could not be sent.');
  }
  return user;
}
