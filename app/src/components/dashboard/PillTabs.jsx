import { useLayoutEffect, useRef, useState } from 'react';

/**
 * Segmented control with a sliding active indicator.
 * choices: [{ key, label }]. Content cross-fade is the caller's job.
 */
export default function PillTabs({ label, choices, value, onChange }) {
  const listRef = useRef(null);
  const [indicator, setIndicator] = useState({ left: 0, width: 0 });
  useLayoutEffect(() => {
    const list = listRef.current;
    const active = list?.querySelector('[aria-pressed="true"]');
    if (list && active) {
      const listBox = list.getBoundingClientRect();
      const box = active.getBoundingClientRect();
      setIndicator({ left: box.left - listBox.left, width: box.width });
    }
  }, [value, choices]);
  return (
    <div ref={listRef} className="pill-tabs" role="group" aria-label={label}>
      <span className="pill-indicator" aria-hidden="true" style={{ left: indicator.left, width: indicator.width }} />
      {choices.map(choice => (
        <button key={choice.key} type="button" aria-pressed={choice.key === value} onClick={() => onChange(choice.key)}>
          {choice.label}
        </button>
      ))}
    </div>
  );
}
