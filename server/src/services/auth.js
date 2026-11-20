import { playerName } from '../../../shared/player-name.mjs';
import { normalizeProfile } from './profile.js';
import { organizerSportOf } from './sports.js';

export const sessionCall = (session, method) => new Promise((resolve, reject) => session[method](error => error ? reject(error) : resolve()));

export async function identity(user, models) {
  return {
    id: String(user._id), email: user.email, roles: user.roles, profile: normalizeProfile(user.profile),
    status: user.status, label: playerName(user.profile),
    organizerSport: user.roles.includes('tournament_organizer') ? organizerSportOf(user) : null,
    // Organizers approved before sports existed have none saved and may pick one once.
    organizerSportChosen: Boolean(user.organizerSport),
    organizerTournaments: await models.tournament_organizers.find({ userId: user._id, status: { $ne: 'revoked' } }).select('tournamentId role -_id').lean(),
  };
}

export async function rotateSession(req, userId) {
  await sessionCall(req.session, 'regenerate');
  req.session.userId = String(userId);
  req.session.authenticatedAt = Date.now();
  await sessionCall(req.session, 'save');
}
