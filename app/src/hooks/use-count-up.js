import { useEffect, useRef, useState } from 'react';

/** Count-up for KPI numbers. Formats via `format`. Respects reduced motion. */
export function useCountUp(target, format) {
  const formatRef = useRef(format);
  useEffect(() => { formatRef.current = format; });
  const [display, setDisplay] = useState(() => format(0));
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setDisplay(formatRef.current(target)); return undefined; }
    let frame = 0;
    const start = performance.now();
    const duration = 500;
    const tick = now => {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(formatRef.current(target * eased));
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target]);
  return display;
}
