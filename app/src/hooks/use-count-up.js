import { useEffect, useRef, useState } from 'react';

/**
 * Count-up when the target changes after mount. Mounts at the final value
 * (no zero flash, deterministic in tests). Respects reduced motion.
 */
export function useCountUp(target, format) {
  const formatRef = useRef(format);
  useEffect(() => { formatRef.current = format; });
  const [display, setDisplay] = useState(() => format(target));
  const mounted = useRef(false);
  useEffect(() => {
    if (!mounted.current) { mounted.current = true; setDisplay(formatRef.current(target)); return undefined; }
    if (typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setDisplay(formatRef.current(target)); return undefined; }
    const from = 0;
    let frame = 0;
    const start = performance.now();
    const duration = 500;
    const tick = now => {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(formatRef.current(from + (target - from) * eased));
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target]);
  return display;
}
