import { describe, expect, it } from 'vitest';
import { canOpenRoute, getNotificationRoute, routeDashboard } from './notification-route';

const player = { roles: ['player'] };
const organizer = { roles: ['player', 'tournament_organizer'] };

describe('getNotificationRoute', () => {
  it('uses the stored in-app link', () => {
    expect(getNotificationRoute({ actionUrl: '/player/tournaments/t1/draw?tab=bracket' }, player)).toBe('/player/tournaments/t1/draw?tab=bracket');
  });

  it('opens the exact entry for entry notices', () => {
    expect(getNotificationRoute({ actionUrl: '/player/entries', related: { registrationId: 'r1' } }, player)).toBe('/player/entries?entryId=r1');
  });

  it('rejects links that would leave the app', () => {
    for (const actionUrl of ['//evil.test', '/\\evil.test', 'https://evil.test', 'javascript:alert(1)']) {
      expect(getNotificationRoute({ actionUrl }, player)).toBeNull();
    }
  });

  it('sends legacy umpire notices to the page each recipient can open', () => {
    const notice = { actionUrl: '/organizer/matches?tab=umpires' };
    expect(getNotificationRoute(notice, player)).toBe('/player/umpire');
    expect(getNotificationRoute(notice, organizer)).toBe('/organizer/matches?matchesTab=umpires');
  });

  it('opens the organizer workspace from the approval notice once approved', () => {
    expect(getNotificationRoute({ actionUrl: '/player/organizer' }, organizer)).toBe('/organizer/dashboard');
    expect(getNotificationRoute({ actionUrl: '/player/organizer' }, player)).toBe('/player/organizer');
  });

  it('derives a target for older notices without a link', () => {
    expect(getNotificationRoute({ related: { bookingId: 'b1' } }, player)).toBe('/player/bookings');
    expect(getNotificationRoute({ related: { registrationId: 'r1' } }, player)).toBe('/player/entries?entryId=r1');
    expect(getNotificationRoute({ related: { tournamentId: 't1' } }, player)).toBe('/player/tournaments/t1');
  });

  it('returns null for informational notices', () => {
    expect(getNotificationRoute({ type: 'system', related: {} }, player)).toBeNull();
  });
});

describe('canOpenRoute', () => {
  it('opens only dashboards in the user role scope', () => {
    expect(canOpenRoute('/player/bookings', player)).toBe(true);
    expect(canOpenRoute('/organizer/registrations', player)).toBe(false);
    expect(canOpenRoute('/organizer/registrations?tournament=t1', organizer)).toBe(true);
    expect(canOpenRoute('/player/bookings', organizer)).toBe(true);
    expect(canOpenRoute('/court-owner/bookings', { roles: ['staff'] })).toBe(false);
  });

  it('keeps superadmin inside the superadmin dashboard', () => {
    const superadmin = { roles: ['superadmin'] };
    expect(canOpenRoute('/superadmin/users', superadmin)).toBe(true);
    expect(canOpenRoute('/staff/verifications', superadmin)).toBe(false);
    expect(canOpenRoute('/player/bookings', superadmin)).toBe(false);
  });
});

describe('routeDashboard', () => {
  it('names the workspace a route lives in', () => {
    expect(routeDashboard('/player/bookings?x=1')).toBe('/player');
    expect(routeDashboard('/organizer/registrations')).toBe('/organizer');
    expect(routeDashboard('/tournaments/t1')).toBeNull();
  });
});
