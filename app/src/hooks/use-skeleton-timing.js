import { useEffect, useRef, useState } from 'react';

/**
 * Skeleton timing: show nothing if loading resolves under ~150ms,
 * keep the skeleton at least ~300ms once shown to prevent flashing.
 * Drive from initial-load flags, never background refetch flags.
 *
 * Usage: `const skeleton = useSkeletonTiming(loading)` then
 * skeleton → skeleton UI, loading && !skeleton → blank, else content.
 */
export function useSkeletonTiming(loading) {
  const [show, setShow] = useState(false);
  const shownAt = useRef(0);
  useEffect(() => {
    if (loading) {
      shownAt.current = 0;
      const grace = setTimeout(() => { shownAt.current = Date.now(); setShow(true); }, 150);
      return () => clearTimeout(grace);
    }
    if (!shownAt.current) { setShow(false); return undefined; }
    const elapsed = Date.now() - shownAt.current;
    shownAt.current = 0;
    if (elapsed >= 300) { setShow(false); return undefined; }
    const remaining = setTimeout(() => setShow(false), 300 - elapsed);
    return () => clearTimeout(remaining);
  }, [loading]);
  return show;
}
