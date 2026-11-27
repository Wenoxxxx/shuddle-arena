import bcrypt from 'bcrypt';
import { fail } from '../utils/http.js';
import { playerName } from '../../../shared/player-name.mjs';
import { normalizeProfile } from './profile.js';
import { organizerSportOf } from './sports.js';

export const sessionCall = (session, method) => new Promise((resolve, reject) => session[method](error => error ? reject(error) : resolve()));

/**
 * Change a signed-in user's password. The current password is required whenever one is set
 * (Google-only accounts have none). The caller gets a fresh session and every other session of the account is signed out.
 */
/** `verification` is the email-code service: an account with no password (Google sign-up) proves the email with a code instead. */
export async function changePassword(models, req, { currentPassword, password, code }, bcryptRounds, verification) {
  const user = await models.users.findById(req.user._id).select('+passwordHash');
  if (user.passwordHash && !(currentPassword && await bcrypt.compare(currentPassword, user.passwordHash))) {
    fail(400, 'INVALID_PASSWORD', 'Your current password is incorrect.');
  }
  // shortcut: while email delivery is off, consume() passes without a code (as signups do); enforce it always once email is mandatory.
  if (!user.passwordHash) await verification.consume(user.email, code);
  if (user.passwordHash && await bcrypt.compare(password, user.passwordHash)) {
    fail(400, 'SAME_PASSWORD', 'Choose a password you are not using now.');
  }
  await models.users.updateOne({ _id: user._id }, { $set: { passwordHash: await bcrypt.hash(password, bcryptRounds), passwordSetAt: new Date() } });
  await rotateSession(req, user._id);
  // Session documents store the JSON-encoded session, so match the owner id inside it (as account recovery does).
  await models.users.db.collection('sessions').deleteMany({ _id: { $ne: req.sessionID }, session: { $regex: `"userId":"${String(user._id)}"` } });
}

export async function identity(user, models) {
  return {
    id: String(user._id), email: user.email, roles: user.roles, profile: normalizeProfile(user.profile),
    status: user.status, label: playerName(user.profile),
    organizerSport: user.roles.includes('tournament_organizer') ? organizerSportOf(user) : null,
    // Organizers approved before sports existed have none saved and may pick one once.
    organizerSportChosen: Boolean(user.organizerSport),
    // Google sign-ups may have no password; Settings then sets one with an emailed code instead of asking for the current one.
    hasPassword: Boolean(await models.users.exists({ _id: user._id, passwordHash: { $type: 'string' } })),
    // Superadmins without a personal PIN are asked to create one before using the dashboard.
    ...(user.roles.includes('superadmin')
      ? { adminPinConfigured: Boolean(await models.users.exists({ _id: user._id, 'adminPin.hash': { $type: 'string' } })) }
      : {}),
    organizerTournaments: await models.tournament_organizers.find({ userId: user._id, status: { $ne: 'revoked' } }).select('tournamentId role -_id').lean(),
  };
}

export async function rotateSession(req, userId) {
  await sessionCall(req.session, 'regenerate');
  req.session.userId = String(userId);
  req.session.authenticatedAt = Date.now();
  await sessionCall(req.session, 'save');
}
