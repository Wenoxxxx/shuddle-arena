import { useEffect, useState } from 'react';

const STROKES = {
  green: 'var(--color-brand-accent)',
  blue: 'var(--color-blue-500)',
  amber: 'var(--color-amber-500)',
  red: 'var(--color-red-500)',
  purple: 'var(--color-purple-500)',
  gray: 'var(--color-muted-foreground)',
};

/**
 * Segmented donut with a centered total, like a projects-overview ring.
 * segments: [{ label, value, tone }]. Zero-total renders muted.
 * `pie` fills the ring to the center and hides the center text.
 */
export default function DashboardDonut({ segments, centerValue, centerLabel, pie = false }) {
  const total = segments.reduce((sum, segment) => sum + segment.value, 0);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setReady(true));
    return () => cancelAnimationFrame(frame);
  }, [segments]);
  const radius = pie ? 28.5 : 50;
  const strokeWidth = pie ? 57 : 14;
  const circumference = 2 * Math.PI * radius;
  let filled = 0;
  const arcs = segments.map(segment => {
    const fraction = total ? segment.value / total : 0;
    const arc = { ...segment, offset: filled, length: fraction * circumference };
    filled += fraction * circumference;
    return arc;
  });

  return (
    <div className="space-y-3">
      <div className="relative mx-auto size-40">
        <svg viewBox="0 0 120 120" aria-hidden="true" className="size-full -rotate-90">
          <circle cx="60" cy="60" r={radius} fill="none" strokeWidth={strokeWidth} className="stroke-muted" />
          {total > 0 && arcs.map(arc => arc.value > 0 && (
            <circle key={arc.label} cx="60" cy="60" r={radius} fill="none" strokeWidth={strokeWidth}
              strokeLinecap="butt" stroke={STROKES[arc.tone] ?? STROKES.gray} className="donut-arc"
              strokeDasharray={ready ? `${arc.length} ${circumference - arc.length}` : `0 ${circumference}`}
              strokeDashoffset={ready ? -arc.offset : 0}>
              <title>{`${arc.label}: ${arc.value.toLocaleString()}`}</title>
            </circle>
          ))}
        </svg>
        {!pie && <div className="absolute inset-0 grid place-items-center text-center">
          <div>
            <p className="font-display text-2xl font-bold tabular-nums tracking-tight">{centerValue}</p>
            <p className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">{centerLabel}</p>
          </div>
        </div>}
      </div>
      <ul className="space-y-1.5 text-sm tabular-nums">
        {segments.map(segment => (
          <li key={segment.label} className="flex items-center gap-1.5">
            <span className="size-2.5 shrink-0 rounded-full" style={{ background: STROKES[segment.tone] ?? STROKES.gray }} aria-hidden="true" />
            <span className="min-w-0 flex-1 truncate text-muted-foreground">{segment.label}</span>
            <strong className="font-semibold">{segment.value.toLocaleString()}</strong>
          </li>
        ))}
      </ul>
    </div>
  );
}
