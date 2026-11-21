import { useCallback, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { revealThemeChange } from './theme-view-transition';
import { applyTheme, readTheme, THEME_EVENT, THEME_KEY } from './theme-storage';

/**
 * Dashboard theme state, persisted to localStorage.
 * @returns {{theme: string, toggleTheme: () => void}}
 */
export function useSidebarTheme() {
  const [theme, setTheme] = useState(readTheme);
  const transitioning = useRef(false);

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  useEffect(() => {
    const syncTheme = event => {
      if (event.key === THEME_KEY || event.key === null) setTheme(readTheme());
    };
    const syncSameTab = () => setTheme(readTheme());
    window.addEventListener('storage', syncTheme);
    window.addEventListener(THEME_EVENT, syncSameTab);
    return () => {
      window.removeEventListener('storage', syncTheme);
      window.removeEventListener(THEME_EVENT, syncSameTab);
    };
  }, []);

  const toggleTheme = useCallback(() => {
    if (transitioning.current) return;

    const next = theme === 'dark' ? 'light' : 'dark';
    const apply = () => {
      applyTheme(next);
      flushSync(() => setTheme(next));
    };

    revealThemeChange(apply, transitioning);
  }, [theme]);

  return { theme, toggleTheme };
}
