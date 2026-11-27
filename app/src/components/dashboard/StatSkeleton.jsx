import { Skeleton } from '../ui/skeleton';

/**
 * Pixel-mirror of StatCard: same classes and reserves so the card never
 * changes size when real values arrive. Only the number is a shimmer.
 * Pass `trend` when the final card shows a trend row.
 */
export default function StatSkeleton({ title, icon: Icon, trend = false }) {
  return <div className="glass-card stat-card card-tint flex h-full min-w-0 flex-col gap-1.5 p-4 !animate-none sm:p-5" aria-hidden="true">
    <div className="flex items-center justify-between gap-2">
      <p className="stat-card-label min-w-0 flex-1 text-xs font-medium leading-snug break-words text-muted-foreground">{title}</p>
      <span className="stat-badge"><Icon size={16} strokeWidth={1.8} className="shrink-0 text-muted-foreground" /></span>
    </div>
    <div className="stat-card-value font-display text-3xl font-bold tracking-tight tabular-nums"><Skeleton className="shimmer h-[1lh] w-3/4" /></div>
    <div className="mt-auto min-h-5 text-xs">{trend ? ' ' : null}</div>
  </div>;
}
