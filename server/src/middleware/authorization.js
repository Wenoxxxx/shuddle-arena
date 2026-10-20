import { fail, get, isAdmin, sameId } from '../utils/http.js';

/** Require ownership or active facility staff membership with the named permission. */
export async function facilityAccess(models, user, facilityId, permission, ownerOnly = false) {
  const facility = await get(models.facilities, String(facilityId));
  if (isAdmin(user) || sameId(facility.ownerId, user._id)) return facility;
  if (!ownerOnly && user.roles.includes('staff')) {
    const filter = { facilityId, userId: user._id, status: 'active' };
    if (permission) filter.permissions = permission;
    if (await models.facility_staff.exists(filter)) return facility;
  }
  fail(403, 'FORBIDDEN', 'This facility is outside your account scope');
}

export async function facilityOperationalAccess(models, user, facilityId, permission) {
  const facility = await get(models.facilities, String(facilityId));
  if (isAdmin(user)) return facility;
  if (!user.roles.includes('staff') || !await models.facility_staff.exists({
    facilityId, userId: user._id, status: 'active', permissions: permission,
  })) fail(403, 'FORBIDDEN', 'This facility is outside your account scope');
  return facility;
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
