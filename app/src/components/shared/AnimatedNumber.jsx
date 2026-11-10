import { useEffect, useRef, useState } from 'react';

/**
 * AnimatedNumber — flickers through random values before settling on the
 * final number. Purely presentational; `text` stays the source of truth.
 * Honors prefers-reduced-motion by rendering the final value immediately.
 *
 * `text` may carry affixes ("₱1,234", "12%"); the numeric part animates,
 * affixes stay fixed. Non-numeric text ("—") renders as-is.
 */
export default function AnimatedNumber({ text, duration = 700, className }) {
  const parsed = parseNumeric(String(text ?? ''));
  const [display, setDisplay] = useState(parsed ? parsed.target : null);
  const previous = useRef(parsed ? parsed.target : 0);

  useEffect(() => {
    if (!parsed) {
      setDisplay(null);
      previous.current = 0;
      return;
    }
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      setDisplay(parsed.target);
      previous.current = parsed.target;
      return;
    }
    const from = previous.current;
    if (from === parsed.target) {
      setDisplay(parsed.target);
      return;
    }
    let frame;
    const startedAt = performance.now();
    const tick = (now) => {
      const progress = Math.min(1, (now - startedAt) / duration);
      const eased = 1 - (1 - progress) ** 3;
      const jitter = progress < 1 ? (1 - progress) * parsed.target * 0.3 * (Math.random() - 0.5) * 2 : 0;
      setDisplay(from + (parsed.target - from) * eased + jitter);
      if (progress < 1) frame = requestAnimationFrame(tick);
      else previous.current = parsed.target;
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [text]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!parsed) return <span className={className}>{text}</span>;
  return <span className={className}>{parsed.format(display ?? parsed.target)}</span>;
}

function parseNumeric(text) {
  const match = /^([^0-9-]*)(-?[0-9][0-9,]*(\.[0-9]+)?)(.*)$/.exec(text.trim());
  if (!match) return null;
  const [, prefix, raw, decimals, suffix] = match;
  const target = Number(raw.replaceAll(',', ''));
  if (!Number.isFinite(target)) return null;
  const fractionDigits = decimals ? decimals.length - 1 : 0;
  return {
    target,
    format: (value) => `${prefix}${Number(value).toLocaleString('en-US', { minimumFractionDigits: fractionDigits, maximumFractionDigits: fractionDigits })}${suffix}`,
  };
}
