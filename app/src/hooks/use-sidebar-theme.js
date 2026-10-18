import { useCallback, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';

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
  const transitioning = useRef(false);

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
    if (transitioning.current) return;

    const next = theme === DARK ? LIGHT : DARK;
    const apply = () => {
      document.documentElement.classList.toggle('dark', next === DARK);
      document.documentElement.style.colorScheme = next;
      flushSync(() => setTheme(next));
    };

    if (!document.startViewTransition || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      apply();
      return;
    }

    transitioning.current = true;
    const transition = document.startViewTransition(apply);
    transition.ready.then(() => {
      const x = 0;
      const y = window.innerHeight;
      const radius = Math.hypot(window.innerWidth, window.innerHeight);
      document.documentElement.animate(
        { clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
        { duration: 700, easing: 'cubic-bezier(.32,.72,0,1)', pseudoElement: '::view-transition-new(root)' },
      );
    }).catch(() => {
      // Transition may be skipped if document becomes hidden.
    });
    transition.finished.finally(() => { transitioning.current = false; });
  }, [theme]);

  return { theme, toggleTheme };
}
