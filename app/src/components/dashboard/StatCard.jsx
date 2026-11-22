import { Card, CardContent } from '../ui/card';
import { useCountUp } from '../../hooks/use-count-up';

const ACCENT_ICON = {
  green: 'text-brand-accent',
  blue: 'text-blue-600 dark:text-blue-400',
  amber: 'text-amber-600 dark:text-amber-400',
  purple: 'text-purple-600 dark:text-purple-400',
  teal: 'text-teal-600 dark:text-teal-400',
  red: 'text-red-600 dark:text-red-400',
};

const toNumber = value => {
  const parsed = Number(String(value).replace(/[^0-9.]/g, ''));
  return Number.isFinite(parsed) && String(value).match(/\d/) ? parsed : null;
};

export default function StatCard({ title, value, icon: Icon, trend, trendLabel, accent = 'green', revealIndex }) {
  const tone = trend?.startsWith('+') ? 'bg-green-100 text-green-700' : trend?.startsWith('-') ? 'bg-red-100 text-red-700' : 'bg-muted text-muted-foreground';
  const numeric = toNumber(value);
  const counted = useCountUp(numeric ?? 0, current => {
    const rounded = Math.round(current).toLocaleString('en-PH');
    return numeric === null ? value : String(value).replace(/[\d,]+(\.\d+)?/, rounded);
  });

  return (
    <Card size="sm" className={`stat-card card-tint min-w-0 shadow-sm transition-shadow duration-200 hover:shadow-md ${revealIndex !== undefined ? 'reveal' : ''}`}
      style={revealIndex !== undefined ? { '--reveal-index': revealIndex } : undefined}>
      <CardContent className="flex h-full flex-col gap-1.5">
        <div className="flex items-center justify-between gap-2">
          <p className="stat-card-label min-w-0 flex-1 text-xs font-medium leading-snug break-words text-muted-foreground">{title}</p>
          <span className="stat-badge" aria-hidden="true"><Icon size={16} strokeWidth={1.8} className={`shrink-0 ${ACCENT_ICON[accent] ?? ACCENT_ICON.green}`} /></span>
        </div>

        <h3 className="stat-card-value font-display text-3xl font-bold tracking-tight tabular-nums text-brand-accent">
          {numeric === null ? value : counted}
        </h3>

        <div className="mt-auto flex min-h-5 flex-wrap items-center gap-1.5">
          {trend ? (
            <>
              <span className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold tabular-nums ${tone}`}>
                {trend}
              </span>
              {trendLabel ? <span className="text-xs text-muted-foreground">{trendLabel}</span> : null}
            </>
          ) : trendLabel ? (
            <span className="text-xs text-muted-foreground">{trendLabel}</span>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}
