import { describe, expect, it } from 'vitest';
import { SIGNUP_ROLES, canAccessOrganizer, hasCapability, hasRole, organizerRoleFor } from './access';

describe('hasCapability (spec §6 matrix)', () => {
  it('reserves full CRUD for superadmin', () => {
    expect(hasCapability('superadmin', 'fullCrud')).toBe(true);
    expect(hasCapability('court_owner', 'fullCrud')).toBe(false);
    expect(hasCapability('player', 'fullCrud')).toBe(false);
  });

  it('lets owners manage courts and staff, not staff themselves', () => {
    expect(hasCapability('court_owner', 'manageCourts')).toBe(true);
    expect(hasCapability('court_owner', 'manageStaff')).toBe(true);
    expect(hasCapability('staff', 'manageCourts')).toBe(false);
    expect(hasCapability('staff', 'manageStaff')).toBe(false);
  });

  it('gives booking operations to staff, view to owners', () => {
    expect(hasCapability('staff', 'bookingOperations')).toBe(true);
    expect(hasCapability('court_owner', 'bookingOperations')).toBe(false);
    expect(hasCapability('court_owner', 'bookingView')).toBe(true);
  });

  it('restricts tournament creation to organizers (and superadmin)', () => {
    expect(hasCapability('tournament_organizer', 'createTournaments')).toBe(true);
    expect(hasCapability('player', 'createTournaments')).toBe(false);
    expect(hasCapability('court_owner', 'createTournaments')).toBe(false);
  });

  it('lets players and organizers book courts and register', () => {
    for (const role of ['player', 'tournament_organizer', 'superadmin']) {
      expect(hasCapability(role, 'bookCourts')).toBe(true);
      expect(hasCapability(role, 'registerTournament')).toBe(true);
    }
    expect(hasCapability('staff', 'bookCourts')).toBe(false);
    expect(hasCapability('court_owner', 'registerTournament')).toBe(false);
  });

  it('keeps reports from players but allows ops roles', () => {
    for (const role of ['superadmin', 'court_owner', 'staff', 'tournament_organizer']) {
      expect(hasCapability(role, 'generateReports')).toBe(true);
    }
    expect(hasCapability('player', 'generateReports')).toBe(false);
  });

  it('returns false for unknown capabilities', () => {
    expect(hasCapability('player', 'fly')).toBe(false);
  });
});

describe('canAccessOrganizer', () => {
  it('unlocks for accounts carrying the organizer role', () => {
    expect(canAccessOrganizer({ roles: ['player', 'tournament_organizer'] })).toBe(true);
  });

  it('locks plain players and roleless users', () => {
    expect(canAccessOrganizer({ roles: ['player'] })).toBe(false);
    expect(canAccessOrganizer({ roles: [] })).toBe(false);
    expect(canAccessOrganizer(null)).toBe(false);
  });
});

describe('organizerRoleFor', () => {
  const links = [
    { tournamentId: 'T1', userId: 'U1', role: 'main' },
    { tournamentId: 'T1', userId: 'U2', role: 'co' },
  ];

  it('resolves main and co standings', () => {
    expect(organizerRoleFor('U1', 'T1', links)).toBe('main');
    expect(organizerRoleFor('U2', 'T1', links)).toBe('co');
  });

  it('returns null for outsiders and other tournaments', () => {
    expect(organizerRoleFor('U9', 'T1', links)).toBe(null);
    expect(organizerRoleFor('U1', 'T2', links)).toBe(null);
    expect(organizerRoleFor('U1', 'T1', [])).toBe(null);
  });
});

describe('hasRole and SIGNUP_ROLES', () => {
  it('checks membership safely', () => {
    expect(hasRole({ roles: ['staff'] }, 'staff')).toBe(true);
    expect(hasRole(null, 'staff')).toBe(false);
  });

  it('limits public signup to players and court owners', () => {
    expect(SIGNUP_ROLES).toEqual(['player', 'court_owner']);
  });
});
