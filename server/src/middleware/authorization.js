import { fail, get, isAdmin } from '../utils/http.js';

/** Single-arena system: no facilities collection. Staff, owners and admins share the one arena;
 *  route-level roles() gates remain; `permission` is kept for future use. */
export async function facilityAccess(models, _user, _facilityId, _permission, _ownerOnly = false) {
  if (isAdmin(_user) || _user.roles.includes('court_owner') || _user.roles.includes('staff')) return null;
  fail(403, 'FORBIDDEN', 'This arena is outside your account scope');
}

export async function facilityOperationalAccess(models, user, _facilityId, _permission) {
  if (isAdmin(user) || user.roles.includes('staff')) return null;
  fail(403, 'FORBIDDEN', 'This arena is outside your account scope');
}

export async function tournamentAccess(models, user, tournamentId, mainOnly = false) {
  const tournament = await get(models.tournaments, String(tournamentId));
  if (isAdmin(user)) return tournament;
  const filter = { tournamentId, userId: user._id, status: { $ne: 'revoked' } };
  if (mainOnly) filter.role = 'main';
  if (!user.roles.includes('tournament_organizer') || !await models.tournament_organizers.exists(filter)) {
    fail(403, 'FORBIDDEN', 'This tournament is outside your account scope');
  }
  return tournament;
}
