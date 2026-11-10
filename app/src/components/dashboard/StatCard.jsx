import { Card, CardContent } from '../ui/card';

const ACCENTS = {
  green: 'bg-brand-accent/10 text-brand-accent',
  blue: 'bg-blue-500/10 text-blue-600 dark:text-blue-400',
  amber: 'bg-amber-500/10 text-amber-600 dark:text-amber-400',
  purple: 'bg-purple-500/10 text-purple-600 dark:text-purple-400',
  teal: 'bg-teal-500/10 text-teal-600 dark:text-teal-400',
  red: 'bg-red-500/10 text-red-600 dark:text-red-400',
};

export default function StatCard({ title, value, icon: Icon, trend, trendLabel, accent = 'green' }) {
  const tone = trend?.startsWith('+') ? 'bg-green-100 text-green-700' : trend?.startsWith('-') ? 'bg-red-100 text-red-700' : 'bg-muted text-muted-foreground';

  return (
    <Card size="sm" className="bg-card shadow-sm transition-shadow duration-200 hover:shadow-md">
      <CardContent className="flex h-full flex-col">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="mb-0.5 text-xs font-medium text-muted-foreground">{title}</p>
            <h3 className="font-display text-xl font-bold tracking-tight tabular-nums text-foreground">{value}</h3>
          </div>
          <div className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${ACCENTS[accent] ?? ACCENTS.green}`}>
            <Icon size={16} strokeWidth={1.8} />
          </div>
        </div>

        <div className="mt-auto flex min-h-7 flex-wrap items-center gap-1.5 pt-3">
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
