import { Card, CardContent } from '../ui/card';

export default function StatCard({ title, value, icon: Icon, trend, trendLabel }) {
  const isPositive = trend?.startsWith('+');

  return (
    <Card className="border-0 bg-card shadow-sm transition-shadow duration-200 hover:shadow-md pl-4">
      <CardContent className="p-2.5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="mb-2 text-sm font-medium text-muted-foreground">{title}</p>
            <h3 className="font-display text-2xl font-bold tracking-tight text-foreground">{value}</h3>
          </div>
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-brand-accent/10 text-brand-accent">
            <Icon size={16} strokeWidth={1.8} />
          </div>
        </div>

        {trend && (
          <div className="mt-4 flex items-center gap-2">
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
