// Mock auth session per system spec §5.1/§5.2.
// Roles come from the signed-in account, never from the URL. Organizer access
// is an upgrade unlocked on a player account (staff approval or invite code).
// TODO: replace MOCK_USERS + timeouts with the real auth API.

import { createContext, useCallback, useContext, useMemo, useState } from 'react';

const MOCK_USERS = {
  'superadmin': { id: 'u-super', roles: ['superadmin'], label: 'Superadmin' },
  'court-owner': { id: 'u-owner', roles: ['court_owner'], label: 'Court owner' },
  'staff': { id: 'u-ramon', roles: ['player', 'staff'], label: 'Staff' },
  'organizer': { id: 'u-maria', roles: ['player', 'tournament_organizer'], label: 'Organizer' },
  'player': { id: 'u-alex', roles: ['player'], label: 'Player' },
};

const AuthContext = createContext(null);

export function AuthProvider({ children, initialRole = 'player' }) {
  const [currentUser, setCurrentUser] = useState(MOCK_USERS[initialRole] ?? MOCK_USERS.player);

  const switchRole = useCallback((role) => {
    setCurrentUser(MOCK_USERS[role] ?? MOCK_USERS.player);
  }, []);

  // TODO: backend API — approve organizer_requests entry, append
  // tournament_organizer to the player account, notify the player.
  const grantOrganizerAccess = useCallback((userId) => {
    void userId;
    setCurrentUser((prev) =>
      prev.roles.includes('tournament_organizer')
        ? prev
        : { ...prev, roles: [...prev.roles, 'tournament_organizer'] },
    );
  }, []);

  const value = useMemo(
    () => ({ currentUser, switchRole, grantOrganizerAccess }),
    [currentUser, switchRole, grantOrganizerAccess],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components -- co-located session hook for the mock auth provider
export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
