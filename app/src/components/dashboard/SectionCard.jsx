import { Link } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';
import GlassCard from './GlassCard';
import { cn } from '@/lib/utils';

/** Card with a Panze-style header: title, subtitle, view-all arrow link. */
export default function SectionCard({ title, subtitle, viewAll, action, variant, revealIndex, className, children, labelledBy }) {
  const headingId = labelledBy ?? `section-${String(title).toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
  return (
    <GlassCard variant={variant} revealIndex={revealIndex} className={cn('min-w-0 p-4 sm:p-5', className)} aria-labelledby={labelledBy ? undefined : headingId}>
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 id={labelledBy ? undefined : headingId} className="font-display text-base font-semibold tracking-tight">{title}</h2>
          {subtitle && <p className="mt-0.5 text-xs text-muted-foreground">{subtitle}</p>}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {action}
          {viewAll && <Link to={viewAll.to} className="inline-flex items-center gap-0.5 text-sm font-medium text-brand-accent hover:underline">{viewAll.label} <ArrowUpRight size={15} aria-hidden="true" /></Link>}
        </div>
      </div>
      {children}
    </GlassCard>
  );
}
