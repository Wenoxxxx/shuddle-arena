import { Card, CardContent } from '../ui/card';
import { Skeleton } from '../ui/skeleton';

/**
 * Pixel-mirror of StatCard: identical layout, paddings, and reserves so the
 * card never changes size when real values arrive. Only the number is a
 * shimmer; the label renders real text to wrap exactly like the final card.
 */
export default function StatSkeleton({ title, icon: Icon }) {
  return <Card size="sm" className="min-w-0 bg-card shadow-sm" aria-hidden="true"><CardContent className="flex h-full flex-col gap-1.5">
    <div className="flex items-center justify-between gap-2">
      <p className="min-w-0 flex-1 text-xs font-medium leading-snug break-words text-muted-foreground">{title}</p>
      <Icon size={16} strokeWidth={1.8} className="shrink-0 text-muted-foreground" />
    </div>
    <div className="font-display text-3xl font-bold leading-none tabular-nums"><Skeleton className="h-9 w-3/4" /></div>
    <div className="mt-auto min-h-5" />
  </CardContent></Card>;
}
