import { Card, CardContent } from '../ui/card';

export default function StatCard({ title, value, icon: Icon, trend, trendLabel }) {
  const isPositive = trend?.startsWith('+');

  return (
    <Card size="sm" className="bg-card shadow-sm transition-shadow duration-200 hover:shadow-md">
      <CardContent>
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="mb-0.5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{title}</p>
            <h3 className="font-display text-xl font-bold tracking-tight text-foreground">{value}</h3>
          </div>
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-brand-accent/10 text-brand-accent">
            <Icon size={16} strokeWidth={1.8} />
          </div>
        </div>

        {trend && (
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <span className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold ${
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
