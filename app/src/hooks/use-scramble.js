import { useEffect, useRef } from 'react';

const STEPS = 14;
const STEP_MS = 45;

/** Replaces the digits that have not settled yet with random ones, left to right, keeping length and separators. */
export function scrambleText(text, progress) {
  const settled = Math.floor(text.length * progress);
  return text.replace(/\d/g, (digit, index) => (index < settled ? digit : String(Math.floor(Math.random() * 10))));
}

/**
 * Scrambles digits in place on mount and whenever the text changes. Only the `data-scramble`
 * overlay attribute changes, so the real text keeps its width and screen readers never hear random digits.
 */
export function useScramble(text) {
  const ref = useRef(null);
  useEffect(() => {
    const node = ref.current;
    if (!node || !/\d/.test(text) || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return undefined;
    let step = 0;
    node.dataset.scramble = scrambleText(text, 0);
    const timer = setInterval(() => {
      step += 1;
      if (step < STEPS) { node.dataset.scramble = scrambleText(text, step / STEPS); return; }
      clearInterval(timer);
      delete node.dataset.scramble;
    }, STEP_MS);
    return () => { clearInterval(timer); delete node.dataset.scramble; };
  }, [text]);
  return ref;
}
