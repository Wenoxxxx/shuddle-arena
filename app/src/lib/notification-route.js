import { canAccessOrganizer, hasRole } from './access';

// Umpire notices share this organizer-only link even when they go to the invited player, who usually lacks organizer access.
const LEGACY_UMPIRE_URL = '/organizer/matches?tab=umpires';
// Dashboard prefix -> role that owns it.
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
  // The organizer-approval notice points at the request page; once approved the workspace itself is the useful target.
  if (route === '/player/organizer' && canAccessOrganizer(user)) return '/organizer/dashboard';
  if (route) return route;
  // Older notices stored no link. Every one of them went to the player it was about.
  if (related.bookingId) return '/player/bookings';
  if (related.registrationId) return entryRoute(related.registrationId);
  if (related.tournamentId) return `/player/tournaments/${encodeURIComponent(related.tournamentId)}`;
  return null;
}

/** The dashboard prefix ('/player', '/organizer', ...) a route lives in, or null for non-dashboard pages. */
export function routeDashboard(route) {
  const prefix = route.split(/[/?#]/)[1];
  return ROUTE_ROLES[prefix] ? `/${prefix}` : null;
}

/** Whether the route's dashboard belongs to one of `user`'s own roles. */
export function canOpenRoute(route, user) {
  const role = ROUTE_ROLES[route.split(/[/?#]/)[1]];
  // Stricter than DashboardLayout on purpose: superadmin may browse every dashboard, but a notice only opens pages in the user's own role scope.
  return !role || hasRole(user, role);
}
