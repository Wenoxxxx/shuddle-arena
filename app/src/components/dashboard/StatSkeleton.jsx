import { Card, CardContent, CardHeader } from '../ui/card';
import { Skeleton } from '../ui/skeleton';

export default function StatSkeleton({ title, icon: Icon }) {
  return <Card size="sm" className="min-w-0"><CardHeader className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2"><p className="text-xs font-medium text-muted-foreground">{title}</p><Icon className="size-4 text-muted-foreground" aria-hidden="true" /></CardHeader><CardContent><Skeleton className="h-7 w-16" /></CardContent></Card>;
}
