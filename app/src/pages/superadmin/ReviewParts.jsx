/* eslint-disable react-refresh/only-export-components */
import { Inbox } from 'lucide-react';
import { Card, CardContent } from '../../components/ui/card';
import { Skeleton } from '../../components/ui/skeleton';
import StatusPill from '../../components/shared/StatusPill';

// Shared layout pieces for the review queues (staff verifications, superadmin recovery).

const STATUS_TONES = {
  pending: 'warning', approved_hold: 'info', applied: 'success', verified: 'success', approved: 'success',
  declined: 'danger', rejected: 'danger', objected: 'danger', cancelled: 'neutral',
};

export const humanize = value => String(value ?? '').replaceAll('_', ' ');
export const formatDate = value => value ? new Date(value).toLocaleDateString() : '—';
export const formatDateTime = value => value ? new Date(value).toLocaleString() : '—';

/** Short "3h ago" age for queue rows; falls back to the date after a week. */
export function timeAgo(value, now = Date.now()) {
  if (!value) return '';
  const minutes = Math.max(0, Math.round((now - new Date(value).getTime()) / 60000));
  if (minutes < 60) return `${minutes || 1}m ago`;
  if (minutes < 1440) return `${Math.round(minutes / 60)}h ago`;
  if (minutes < 10080) return `${Math.round(minutes / 1440)}d ago`;
  return formatDate(value);
}

/** Status chip with a tone that matches the review outcome. */
export function ReviewStatus({ status }) {
  return <StatusPill tone={STATUS_TONES[status] ?? 'neutral'} className="capitalize">{humanize(status)}</StatusPill>;
}

/** Labelled facts in a responsive grid; empty values show an em dash so gaps are visible. */
export function Details({ items, className = '' }) {
  return <dl className={`grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2 ${className}`}>
    {items.map(([label, value]) => <div key={label} className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="break-words font-medium text-foreground">{value || '—'}</dd>
    </div>)}
  </dl>;
}

export function QueueSkeleton({ label }) {
  return <div role="status" aria-label={label} className="grid gap-3">
    {Array.from({ length: 3 }, (_, index) => <Card key={index} size="sm" aria-hidden="true"><CardContent className="space-y-3">
      <Skeleton className="h-4 w-2/5" /><div className="grid gap-2 sm:grid-cols-2"><Skeleton className="h-8" /><Skeleton className="h-8" /></div><Skeleton className="h-7 w-40" />
    </CardContent></Card>)}
  </div>;
}

export function EmptyQueue({ children }) {
  return <div className="flex flex-col items-center gap-2 py-10 text-center text-sm text-muted-foreground">
    <Inbox className="size-8 text-muted-foreground/60" aria-hidden="true" />
    <p>{children}</p>
  </div>;
}

/** Two-way decision picker; buttons beat a dropdown when there are only two outcomes. */
export function DecisionChoice({ value, onChange, options }) {
  return <div role="radiogroup" aria-label="Decision" className="grid grid-cols-2 gap-2">
    {options.map(option => {
      const active = value === option.value;
      return <button key={option.value} type="button" role="radio" aria-checked={active} disabled={option.disabled} onClick={() => onChange(option.value)}
        className={`rounded-xl border px-3 py-2.5 text-left text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${active
          ? (option.tone === 'danger' ? 'border-destructive bg-destructive/10 text-destructive' : 'border-primary bg-primary/10 text-primary')
          : 'border-border hover:bg-muted'}`}>
        <span className="block font-semibold">{option.label}</span>
        {option.hint && <span className="block text-xs text-muted-foreground">{option.hint}</span>}
      </button>;
    })}
  </div>;
}
