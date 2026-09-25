import { Card, CardContent } from '../ui/card';

export default function StatCard({ title, value, icon: Icon, trend, trendLabel }) {
  const isPositive = trend?.startsWith('+');

  return (
    <Card className="border-0 bg-card shadow-sm transition-shadow duration-200 hover:shadow-md">
      <CardContent>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground sm:text-sm sm:font-medium sm:normal-case">{title}</p>
            <h3 className="font-display text-xl font-bold tracking-tight text-foreground sm:text-2xl">{value}</h3>
          </div>
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-brand-accent/10 text-brand-accent">
            <Icon size={18} strokeWidth={1.8} />
          </div>
        </div>

        {trend && (
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <span className={`inline-flex rounded-full px-2.5 py-1 text-[11px] font-semibold ${
              isPositive ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'
            }`}>
              {trend}
            </span>
            <span className="text-xs text-muted-foreground">{trendLabel}</span>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
