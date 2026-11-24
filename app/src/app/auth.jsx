import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { authApi } from '../lib/api';
import { prefetchPictures, setPictureViewer } from '../hooks/use-picture-url';
import { applyTheme } from '../hooks/theme-storage';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [currentUser, setCurrentUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const refresh = useCallback(() => authApi.me().then(async ({ data }) => {
      setPictureViewer(data.id);
      await prefetchPictures([data.id]);
      setCurrentUser(data);
      setError(null);
      return data;
    }).catch(failure => {
      setPictureViewer();
      setCurrentUser(null);
      setError(failure.status === 401 ? null : failure.message);
      return null;
    }).finally(() => {
      setLoading(false);
    }), []);
  useEffect(() => { void refresh(); }, [refresh]);
  const logout = useCallback(async () => {
    await authApi.logout();
    applyTheme('light');
    setPictureViewer();
    setCurrentUser(null);
  }, []);
  const value = useMemo(() => ({ currentUser, loading, error, refresh, logout }), [currentUser, loading, error, refresh, logout]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components -- provider and hook share context
export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside <AuthProvider>');
  return context;
}
