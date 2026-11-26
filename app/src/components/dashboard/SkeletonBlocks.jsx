import { Skeleton } from '../ui/skeleton';
import { cn } from '@/lib/utils';

function Shimmer({ className, children, ...props }) {
  return <Skeleton aria-hidden="true" className={cn('shimmer border-0', className)} {...props}>{children}</Skeleton>;
}

/** Rounded chart placeholder: title lines plus an area/line shape. */
export function ChartSkeleton({ label }) {
  return (
    <div role="status" aria-label={label} className="space-y-3">
      <Shimmer className="h-4 w-1/3" />
      <Shimmer className="h-3 w-1/2" />
      <svg viewBox="0 0 300 120" className="h-36 w-full sm:h-44" aria-hidden="true">
        <path d="M0,95 C40,80 60,60 90,68 C120,76 140,40 170,48 C200,56 220,30 250,36 L300,24 L300,120 L0,120 Z" fill="currentColor" className="text-muted opacity-40" />
        <path d="M0,95 C40,80 60,60 90,68 C120,76 140,40 170,48 C200,56 220,30 250,36 L300,24" fill="none" stroke="currentColor" strokeWidth="2.5" className="text-muted-foreground opacity-50" />
      </svg>
    </div>
  );
}

/** Avatar circle, two text lines, pill on the right. Repeated rows. */
export function ListRowsSkeleton({ label, rows = 4 }) {
  return (
    <div role="status" aria-label={label} className="space-y-2.5">
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="flex items-center gap-3">
          <Shimmer className="size-9 shrink-0 rounded-full" />
          <div className="min-w-0 flex-1 space-y-1.5">
            <Shimmer className="h-3.5 w-3/5" />
            <Shimmer className="h-3 w-2/5" />
          </div>
          <Shimmer className="h-6 w-16 shrink-0 rounded-full" />
        </div>
      ))}
    </div>
  );
}

/** Hero-shaped placeholder: title bar plus subtitle line. */
export function HeroSkeleton({ label = 'Loading dashboard' }) {
  return (
    <div role="status" aria-label={label} className="space-y-2 rounded-3xl p-5">
      <Shimmer className="h-7 w-2/5" />
      <Shimmer className="h-4 w-3/5" />
    </div>
  );
}
