import { useEffect, useState } from 'react';

// Each message is exactly two lines; the CSS sizes type so the longest line never wraps.
const messages = [['Your court', 'is waiting.'], ['Every match', 'scored live.'], ['Keep your', 'courts busy.']];
export const HEADLINE_INTERVAL_MS = 4000;

/** Hero headline that loops through messages, swiping each one down to reveal the next. */
export default function HeroHeadline() {
  const [{ current, previous }, setSlide] = useState({ current: 0, previous: null });

  useEffect(() => {
    const timer = setInterval(() => setSlide((s) => ({ previous: s.current, current: (s.current + 1) % messages.length })), HEADLINE_INTERVAL_MS);
    return () => clearInterval(timer);
  }, []);

  return (
    <h2 className="arena-headline-text">
      {messages.map(([first, second], i) => (
        <span key={first} className={i === current ? 'is-in' : i === previous ? 'is-out' : 'is-idle'} aria-hidden={i !== current}>
          <span>{first}</span> <span>{second}</span>
        </span>
      ))}
    </h2>
  );
}
