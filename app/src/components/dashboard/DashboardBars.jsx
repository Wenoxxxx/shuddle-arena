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
 * rows: [{ label, value, total, tone }].
 */
export default function DashboardBars({ rows }) {
  return (
    <ul className="space-y-3">
      {rows.map(row => {
        const percent = row.total ? Math.round(row.value / row.total * 100) : 0;
        return (
          <li key={row.label}>
            <div className="flex items-baseline justify-between gap-2 text-sm">
              <span className="min-w-0 truncate font-medium">{row.label}</span>
              <span className="shrink-0 tabular-nums text-muted-foreground">{row.value.toLocaleString()}</span>
            </div>
            <div className="mt-1 h-2 overflow-hidden rounded-full bg-muted" role="img" aria-label={`${row.label}: ${row.value} of ${row.total} (${percent}%)`}>
              <div className={`h-full rounded-full ${TONES[row.tone] ?? TONES.gray}`} style={{ width: `${percent}%` }} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
