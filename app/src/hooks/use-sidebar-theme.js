import { useCallback, useEffect, useState } from 'react';

const STORAGE_KEY = 'shuddle-theme';
const LIGHT = 'light';
const DARK = 'dark';

function readInitialTheme() {
  if (typeof window === 'undefined') return LIGHT;
  try {
    return window.localStorage.getItem(STORAGE_KEY) || LIGHT;
  } catch {
    return LIGHT;
  }
}

/**
 * Sidebar-scoped theme state, persisted to localStorage.
 * Scoped to sidebar only for now; promote to a global ThemeProvider
 * when dark tokens land for header/pages.
 * @returns {{theme: string, toggleTheme: () => void}}
 */
export function useSidebarTheme() {
  const [theme, setTheme] = useState(readInitialTheme);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, theme);
    } catch {
      // Storage unavailable (private mode); theme still applies in memory.
    }
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === DARK ? LIGHT : DARK));
  }, []);

  return { theme, toggleTheme };
}
