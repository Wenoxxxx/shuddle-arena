// Role model + permission matrix per system spec §2 and §6.
// Organizer is an upgrade unlocked on a player account — never a signup path.
// Staff accounts are owner-created; Super Admin is provisioned.

export const ROLES = ['player', 'staff', 'court_owner', 'tournament_organizer', 'superadmin'];

// Spec §6 permission matrix: capability -> roles holding it.
const CAPABILITY_MATRIX = {
  fullCrud: ['superadmin'],
  manageCourts: ['superadmin', 'court_owner'],
  manageStaff: ['superadmin', 'court_owner'],
  bookingOperations: ['superadmin', 'staff'],
  bookingView: ['superadmin', 'court_owner', 'staff'],
  createTournaments: ['superadmin', 'tournament_organizer'],
  registerTournament: ['superadmin', 'tournament_organizer', 'player'],
  bookCourts: ['superadmin', 'tournament_organizer', 'player'],
  revenueOwnScope: ['superadmin', 'court_owner', 'tournament_organizer'],
  generateReports: ['superadmin', 'court_owner', 'staff', 'tournament_organizer'],
  inviteOrganizers: ['superadmin', 'tournament_organizer'],
};

export function getRoles(user) {
  return user?.roles ?? [];
}

export function hasRole(user, role) {
  return getRoles(user).includes(role);
}

export function hasCapability(role, capability) {
  return (CAPABILITY_MATRIX[capability] ?? []).includes(role);
}

// Organizer dashboard unlock: the player account carries tournament_organizer.
export function canAccessOrganizer(user) {
  return hasRole(user, 'tournament_organizer');
}

// Per-tournament organizer standing from tournament_organizers links.
// links: [{ tournamentId, userId, role: 'main' | 'co' }]. Returns role or null.
export function organizerRoleFor(userId, tournamentId, links = []) {
  const link = links.find((l) => l.tournamentId === tournamentId && l.userId === userId);
  return link?.role ?? null;
}

// Public signup paths per spec §5.1: players + court owners only.
export const SIGNUP_ROLES = ['player', 'court_owner'];
