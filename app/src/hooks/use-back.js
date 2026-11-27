import { useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

/**
 * Back button handler: returns to the previous in-app page (with its filters and tab, which live in the URL),
 * or to `fallback` when this page was opened directly, so Back never leaves the app.
 */
export function useBack(fallback) {
  const navigate = useNavigate();
  // React Router gives only the first entry of a session the key 'default'; any later entry has an in-app page before it.
  const hasPrevious = useLocation().key !== 'default';
  return useCallback(() => {
    if (hasPrevious) navigate(-1);
    else navigate(fallback, { replace: true });
  }, [hasPrevious, navigate, fallback]);
}
