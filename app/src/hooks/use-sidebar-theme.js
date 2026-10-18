import { useCallback, useEffect, useState } from 'react';

const STORAGE_KEY = 'shuddle-theme';
const LIGHT = 'light';
const DARK = 'dark';

function readInitialTheme() {
  if (typeof window === 'undefined') return LIGHT;
  try {
    return window.localStorage.getItem(STORAGE_KEY) === DARK ? DARK : LIGHT;
  } catch {
    return LIGHT;
  }
}

/**
 * Dashboard theme state, persisted to localStorage.
 * @returns {{theme: string, toggleTheme: () => void}}
 */
export function useSidebarTheme() {
  const [theme, setTheme] = useState(readInitialTheme);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === DARK);
    document.documentElement.style.colorScheme = theme;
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
