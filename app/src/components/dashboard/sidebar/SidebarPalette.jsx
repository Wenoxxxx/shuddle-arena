import { useEffect, useMemo, useRef, useState } from 'react';

/**
 * Command palette for sidebar navigation + actions.
 * Filters entries by title; ArrowUp/Down moves, Enter runs, Esc closes.
 * @param {{open: boolean, entries: Array<{title: string, hint: string, run: () => void}>, onClose: () => void}} props
 */
export default function SidebarPalette({ open, entries, onClose }) {
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(0);
  const inputRef = useRef(null);

  const filtered = useMemo(() => {
    const value = query.trim().toLowerCase();
    if (!value) return entries;
    return entries.filter((entry) => entry.title.toLowerCase().includes(value));
  }, [entries, query]);

  useEffect(() => {
    if (!open) return undefined;
    const frame = requestAnimationFrame(() => inputRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [open ]);

  if (!open) return null;

  const safeSelected = filtered.length === 0 ? 0 : Math.min(selected, filtered.length - 1);

  const runEntry = (index) => {
    const entry = filtered[index];
    if (!entry) return;
    onClose();
    entry.run();
  };

  const onKeyDown = (event) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (filtered.length === 0) return;
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setSelected((prev) => (prev + step + filtered.length) % filtered.length);
    }
    if (event.key === 'Enter') runEntry(safeSelected);
  };

  return (
    <div
      className="fixed inset-0 z-[70] grid place-items-start justify-center bg-black/40 px-4 pt-[14vh] backdrop-blur-[6px]"
      onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}
      role="presentation"
    >
      <div className="w-full max-w-[520px] overflow-hidden rounded-[20px] border border-border bg-white shadow-[0_30px_80px_-20px_rgba(0,0,0,0.45)]">
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(event) => { setQuery(event.target.value); setSelected(0); }}
          onKeyDown={onKeyDown}
          placeholder="Search pages and actions"
          aria-label="Search pages and actions"
          className="h-14 w-full border-0 border-b border-border bg-transparent px-5 text-[15px] text-brand-text outline-none placeholder:text-brand-text-mute"
        />
        <ul className="max-h-[320px] overflow-auto p-2">
          {filtered.length === 0 && (
            <li className="flex h-10 items-center justify-center rounded-[10px] text-sm text-brand-text-mute">No results</li>
          )}
          {filtered.map((entry, index) => (
            <li
              key={`${entry.title}-${index}`}
              onClick={() => runEntry(index)}
              className={`flex h-10 cursor-pointer items-center justify-between rounded-[10px] px-3 text-sm ${index === safeSelected ? 'bg-muted text-brand-text' : 'text-brand-text-mute'}`}
            >
              <span>{entry.title}</span>
              <kbd className="rounded-md border border-border px-1.5 py-0.5 text-[11px] font-medium text-brand-text-mute">{entry.hint}</kbd>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
