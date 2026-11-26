import { createHash, randomBytes } from 'node:crypto';
import { fail, get, isAdmin, sameId } from '../utils/http.js';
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

/** A court owner row for the admin oversight list, shaped like staffRow. An inactive owner is a suspended account. */
export function ownerRow(user) {
  return {
    _id: user._id, userId: user._id, status: user.status === 'suspended' ? 'inactive' : user.status, createdAt: user.createdAt,
    user: { _id: user._id, email: user.email, status: user.status, profile: { firstName: user.profile?.firstName, lastName: user.profile?.lastName, suffix: user.profile?.suffix }, roles: user.roles },
  };
}

const EMAIL_INVITES = {
  staff: {
    audit: 'staff', lastName: 'Staff', subject: 'You have been invited to Shuddle Arena staff', intro: 'invited you to join the staff',
    invitedBy: user => user.staff?.invitedBy,
    prepare: (user, invite) => setStaffStatus(user, 'active', invite),
    auditStatus: user => user.staff.status,
  },
  court_owner: {
    audit: 'owner', lastName: 'Owner', subject: 'You have been invited as a Shuddle Arena court owner', intro: 'invited you to join as a court owner',
    invitedBy: user => user.roles.includes('court_owner') && user.ownerInvite?.invitedBy,
    prepare: (user, invite) => { user.roles = ['court_owner']; user.ownerInvite = invite; return user; },
    auditStatus: user => user.status,
  },
};

/** Whether an emailed invite for this role was never taken up, so inviting the same email again resends it. */
export const awaitingSetup = (user, role = 'staff') => Boolean(EMAIL_INVITES[role].invitedBy(user) && !user.passwordHash && !user.googleId);

/** Superadmin switch between active and inactive for a staff member or court owner, audited with the reason. */
export async function setOversightStatus(models, connection, actor, userId, role, { status, reason }) {
  return connection.transaction(async session => {
    const user = await get(models.users, userId, session);
    if (user.status === 'deleted' || !(role === 'staff' ? user.staff : user.roles.includes('court_owner'))) fail(404, 'NOT_FOUND', 'Resource not found');
    if (isAdmin(user)) fail(403, 'FORBIDDEN', 'Superadmin accounts must be provisioned separately');
    const current = role === 'staff' ? user.staff.status : ownerRow(user).status;
    if (!['active', 'inactive'].includes(current)) fail(409, 'CONFLICT', 'Only active or inactive accounts can be changed here');
    if (current === status) fail(409, 'CONFLICT', `This account is already ${status}`);
    if (role === 'staff') setStaffStatus(user, status);
    else user.status = status === 'active' ? 'active' : 'suspended';
    await user.save({ session });
    await models.admin_audit.create([{
      actorId: actor._id, targetId: user._id, targetType: role === 'staff' ? 'staff' : 'user',
      action: role === 'staff' ? 'staff_status_updated' : 'owner_status_updated', reason, before: current, after: status,
    }], { session });
    return user;
  });
}

/**
 * Create a staff or court owner account for a new email and mail it a one-time set-password link.
 * If the email cannot be sent the account is removed again, so a retry starts clean.
 */
export async function inviteByEmail(models, connection, config, actor, email, role) {
  const invite = EMAIL_INVITES[role];
  const targetType = role === 'staff' ? 'staff' : 'user';
  const existing = await models.users.findOne({ email }).select('+passwordHash');
  if (existing && !awaitingSetup(existing, role)) fail(409, 'CONFLICT', 'An account with this email already exists; change its roles instead');
  if (existing && existing.status !== 'active') fail(409, 'CONFLICT', 'This account is inactive; activate it before resending the invite');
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
    await models.admin_audit.create([{ actorId: actor._id, targetId: existing._id, targetType, action: `${invite.audit}_invite_resent`, reason: `Resent invite to ${email}`, after: invite.auditStatus(existing) }], { session });
    return existing;
  }) : await connection.transaction(async session => {
    // Names are required by the schema; the invitee replaces these placeholders after signing in.
    const created = invite.prepare(new models.users({ email, status: 'active', roles: [], profile: { firstName: email.split('@')[0], lastName: invite.lastName } }),
      { invitedBy: actor._id, invitedAt: now });
    await created.save({ session });
    await models.password_resets.create([{ userId: created._id, tokenHash: createHash('sha256').update(token).digest('hex'), expiresAt: new Date(now.getTime() + 24 * 3600000) }], { session });
    await models.admin_audit.create([{ actorId: actor._id, targetId: created._id, targetType, action: `${invite.audit}_invited`, reason: `Invited ${email} by email`, after: 'active' }], { session });
    return created;
  });
  const sent = await sendBrevoEmail(credentials, {
    to: email,
    subject: invite.subject,
    textContent: [
      `A Shuddle Arena administrator ${invite.intro}.`,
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
      models.admin_audit.deleteMany({ targetId: user._id, action: `${invite.audit}_invited` }),
    ]);
    fail(503, 'DELIVERY_FAILED', 'Invitation email could not be sent.');
  }
  return user;
}
