import { useEffect, useState } from 'react';

const TONES = {
  green: 'bg-brand-accent',
  blue: 'bg-blue-500',
  amber: 'bg-amber-500',
  red: 'bg-red-500',
  purple: 'bg-purple-500',
  gray: 'bg-muted-foreground/40',
};

/**
 * Labeled progress bars, like an invoice-overview panel.
 * rows: [{ label, value, total, tone, striped?, detail? }]; `format` prints the value. Width animates on mount.
 */
export default function DashboardBars({ rows, format = value => value.toLocaleString() }) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setReady(true));
    return () => cancelAnimationFrame(frame);
  }, [rows]);
  return (
    <ul className="space-y-3">
      {rows.map(row => {
        const percent = row.total ? Math.round(row.value / row.total * 100) : 0;
        return (
          <li key={row.label}>
            <div className="flex items-baseline justify-between gap-2 text-sm">
              <span className="min-w-0 truncate font-medium">{row.label}</span>
              <span className="shrink-0 tabular-nums text-muted-foreground">{format(row.value)}</span>
            </div>
            {row.detail && <p className="text-xs tabular-nums text-muted-foreground">{row.detail}</p>}
            <div className="bar-track mt-1 h-2" role="progressbar" aria-label={row.label} aria-valuenow={row.value} aria-valuemin={0} aria-valuemax={row.total || 1}>
              <span className={`bar-fill ${TONES[row.tone] ?? TONES.gray}`} data-striped={row.striped ? 'true' : undefined} style={{ width: ready ? `${percent}%` : '0%' }} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
