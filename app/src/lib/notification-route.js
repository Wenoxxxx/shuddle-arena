import { canAccessOrganizer, hasRole } from './access';

// Umpire notices share this organizer-only link even when they go to the invited player, who usually lacks organizer access.
const LEGACY_UMPIRE_URL = '/organizer/matches?tab=umpires';
// Dashboard prefix -> role DashboardLayout requires for it (superadmin opens every dashboard).
const ROUTE_ROLES = { superadmin: 'superadmin', 'court-owner': 'court_owner', staff: 'staff', organizer: 'tournament_organizer', player: 'player' };

// Same-app paths only: a stored "//host" or "/\host" would leave the app.
const internalPath = value => (typeof value === 'string' && /^\/(?![/\\])/.test(value) ? value : null);
const entryRoute = registrationId => `/player/entries?entryId=${encodeURIComponent(registrationId)}`;

/** The in-app route a notification opens for `user`, or null when the notice is informational only. */
export function getNotificationRoute(notification, user) {
  const related = notification?.related ?? {};
  let route = internalPath(notification?.actionUrl);
  if (route === LEGACY_UMPIRE_URL) route = canAccessOrganizer(user) ? '/organizer/matches?matchesTab=umpires' : '/player/umpire';
  if (route === '/player/entries' && related.registrationId) return entryRoute(related.registrationId);
  if (route) return route;
  // Older notices stored no link. Every one of them went to the player it was about.
  if (related.bookingId) return '/player/bookings';
  if (related.registrationId) return entryRoute(related.registrationId);
  if (related.tournamentId) return `/player/tournaments/${encodeURIComponent(related.tournamentId)}`;
  return null;
}

/** Whether `user` holds the role the route's dashboard requires, mirroring DashboardLayout. */
export function canOpenRoute(route, user) {
  const role = ROUTE_ROLES[route.split(/[/?#]/)[1]];
  return !role || hasRole(user, role) || hasRole(user, 'superadmin');
}
