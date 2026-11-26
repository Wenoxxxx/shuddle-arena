import { useCallback, useState } from 'react';

const STORAGE_PREFIX = 'collection-view:';

/**
 * Card layout for a collection, remembered per page.
 * @param {string} key - Name of the collection, so every page keeps its own choice.
 * @param {'grid' | 'list'} defaultView - Layout used until the user picks one.
 * @returns {['grid' | 'list', (view: 'grid' | 'list') => void]} The current layout and a setter that stores it.
 */
export function useCollectionView(key, defaultView = 'grid') {
  const [view, setView] = useState(() => {
    try {
      const stored = localStorage.getItem(STORAGE_PREFIX + key);
      return stored === 'list' || stored === 'grid' ? stored : defaultView;
    } catch {
      // Storage can be refused (private mode); the default layout still works.
      return defaultView;
    }
  });

  const changeView = useCallback((next) => {
    setView(next);
    try {
      localStorage.setItem(STORAGE_PREFIX + key, next);
    } catch {
      // The choice then lasts for this visit only.
    }
  }, [key]);

  return [view, changeView];
}
