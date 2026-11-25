import { useState } from 'react';
import { CircleCheck, Search, TicketX, UserCheck } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/card';
import { Skeleton } from '../../components/ui/skeleton';
import { FormSelect } from '../../components/ui/FormSelect';
import StatCard from '../../components/dashboard/StatCard';
import StatSkeleton from '../../components/dashboard/StatSkeleton';
import BookingDialog from '../../components/shared/BookingDialog';
import DataTable from '../../components/shared/DataTable';
import Pager from '../../components/shared/Pager';
import Page from '../../components/shared/Page';
import StatusPill from '../../components/shared/StatusPill';
import { useApiQuery } from '../../hooks/use-api-query';
import { dateKey } from '../../lib/calendar-date';
import { BOOKING_SWATCHES } from '../../lib/booking-colors';

const timeOf = value => new Date(value).toLocaleTimeString('en-PH', { hour: 'numeric', minute: '2-digit' });
const statusTones = { pending: 'warning', confirmed: 'info', checked_in: 'success', completed: 'neutral', no_show: 'danger', cancelled: 'neutral' };
const statusOptions = [{ value: 'all', label: 'All statuses' }, ...['pending', 'confirmed', 'checked_in', 'completed', 'no_show', 'cancelled'].map(status => ({ value: status, label: status.replaceAll('_', ' ') }))];

export function CheckInsBoard({ onChanged }) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [dialog, setDialog] = useState(null);
  const [queuePage, setQueuePage] = useState(0);
  const [closedPage, setClosedPage] = useState(0);
  const day = dateKey(new Date());
  const courts = useApiQuery('/courts/all');
  const bookings = useApiQuery(`/bookings?date=${day}&limit=100`);
  const loading = courts.loading || bookings.loading;

  const rows = bookings.data.filter(booking => {
    const matchesStatus = filter === 'all' || booking.status === filter;
    return matchesStatus && `${booking.playerName} ${booking.courtName}`.toLowerCase().includes(query.trim().toLowerCase());
  });
  const active = rows.filter(booking => !['completed', 'cancelled', 'no_show'].includes(booking.status));
  const closed = rows.filter(booking => ['completed', 'cancelled', 'no_show'].includes(booking.status));
  const PAGE_SIZE = 10;
  const queuePages = Math.max(1, Math.ceil(active.length / PAGE_SIZE));
  const closedPages = Math.max(1, Math.ceil(closed.length / PAGE_SIZE));
  const safeQueuePage = Math.min(queuePage, queuePages - 1);
  const safeClosedPage = Math.min(closedPage, closedPages - 1);
  const queueShown = active.slice(safeQueuePage * PAGE_SIZE, safeQueuePage * PAGE_SIZE + PAGE_SIZE);
  const closedShown = closed.slice(safeClosedPage * PAGE_SIZE, safeClosedPage * PAGE_SIZE + PAGE_SIZE);
  const expected = bookings.data.filter(booking => ['pending', 'confirmed'].includes(booking.status)).length;
  const checkedIn = bookings.data.filter(booking => booking.status === 'checked_in').length;
  const noShows = bookings.data.filter(booking => booking.status === 'no_show').length;

  return (
    <Page>
      {bookings.error && <p role="alert" className="text-sm text-destructive">{bookings.error}</p>}

      <div className="grid gap-4 sm:grid-cols-3">
        {loading ? [["Expected arrivals", UserCheck], ["Checked in", CircleCheck], ["No-shows", TicketX]].map(([title, icon]) => <StatSkeleton key={title} title={title} icon={icon} />) : <>
        <StatCard title="Expected arrivals" value={expected} icon={UserCheck} accent="blue" trendLabel="pending + confirmed" />
        <StatCard title="Checked in" value={checkedIn} icon={CircleCheck} accent="green" trendLabel="on court now" />
        <StatCard title="No-shows" value={noShows} icon={TicketX} accent="amber" trendLabel="needs follow-up" />
        </>}
      </div>

      <div className="grid items-stretch gap-4 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
      <Card className="min-w-0">
        <CardHeader className="flex-col items-stretch gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <CardTitle className="flex items-baseline gap-2">Arrival queue <span className="font-display text-base font-medium tabular-nums text-muted-foreground">{active.length}</span></CardTitle>
            <Button className="w-fit" onClick={() => setDialog({})}><UserCheck size={16} /> New check-in</Button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="relative min-w-0 flex-1 basis-48"><span className="sr-only">Search player or court</span><Search size={15} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" /><input type="search" value={query} onChange={event => { setQuery(event.target.value); setQueuePage(0); }} placeholder="Search player or court" className="h-10 w-full border border-border bg-background pl-9 pr-3 text-sm outline-none transition-shadow placeholder:text-muted-foreground/70 focus:border-brand-accent/60 focus:ring-2 focus:ring-brand-accent/20" /></label>
            <div className="w-full sm:w-44"><FormSelect label="Filter queue by status" value={filter} onValueChange={value => { setFilter(value); setQueuePage(0); }} options={statusOptions} /></div>
          </div>
        </CardHeader>
        <CardContent className="h-[560px] overflow-y-auto">
          {loading ? <div role="status" aria-label="Loading arrival queue" className="space-y-2">{Array.from({ length: 5 }, (_, index) => <div key={index} className="flex items-center gap-3"><Skeleton className="h-10 w-12" /><div className="flex-1 space-y-1.5"><Skeleton className="h-4 w-2/5" /><Skeleton className="h-3 w-3/5" /></div><Skeleton className="h-6 w-20 rounded-full" /><Skeleton className="h-8 w-20" /></div>)}</div> : active.length ? <>
          <DataTable headers={['Time', 'Player', 'Court', 'Status', 'Payment', { label: 'Manage', align: 'right' }]}>
            {queueShown.map(row => {
              return <tr key={row._id} className="transition-colors hover:bg-brand-accent/5">
                <td className="px-3 py-3"><p className="font-display text-base font-medium tabular-nums text-foreground">{timeOf(row.startAt)}</p><p className="text-xs text-muted-foreground">{row.durationMinutes ?? ''}{row.durationMinutes ? ' min' : ''}</p></td>
                <td className="px-3 py-3 text-sm font-medium text-foreground"><span className="flex items-center gap-2">{BOOKING_SWATCHES.find(swatch => swatch.value === row.color) ? <span className={`size-2.5 shrink-0 rounded-full ${BOOKING_SWATCHES.find(swatch => swatch.value === row.color).dot}`} aria-hidden="true" /> : null}<span className="min-w-0 truncate">{row.playerName}</span></span></td>
                <td className="px-3 py-3 text-sm text-muted-foreground">{row.courtName}</td>
                <td className="px-3 py-3"><StatusPill tone={statusTones[row.status] ?? 'neutral'}>{String(row.status).replaceAll('_', ' ')}</StatusPill></td>
                <td className="px-3 py-3"><StatusPill tone={row.paymentStatus === 'paid' ? 'success' : row.paymentStatus === 'unpaid' ? 'danger' : 'warning'}>{String(row.paymentStatus ?? 'unpaid').replaceAll('_', ' ')}</StatusPill></td>
                <td className="px-3 py-3 text-right"><Button variant="outline" size="sm" className="hover:border-brand-accent/60 hover:text-brand-accent" onClick={() => setDialog({ booking: row })}>Manage<span className="sr-only"> {row.playerName}</span></Button></td>
              </tr>;
            })}
          </DataTable>
          </> : <p className="py-8 text-center text-sm text-muted-foreground">Queue is clear. No arrivals match.</p>}
        </CardContent>
        <div className="flex items-center justify-between gap-2 border-t border-border px-4 pt-3 text-xs tabular-nums text-muted-foreground">
          <span>Page {safeQueuePage + 1} of {queuePages}</span>
          <Pager page={safeQueuePage} pageCount={queuePages} onPrev={() => setQueuePage(page => page - 1)} onNext={() => setQueuePage(page => page + 1)} />
        </div>
      </Card>

      <Card className="min-w-0">
        <CardHeader>
          <CardTitle className="flex items-baseline gap-2">Checked out <span className="font-display text-base font-medium tabular-nums text-muted-foreground">{closed.length}</span></CardTitle>
        </CardHeader>
        <CardContent className="h-[560px] overflow-y-auto">
          {loading ? <div role="status" aria-label="Loading closed bookings" className="space-y-2">{Array.from({ length: 3 }, (_, index) => <div key={index} className="flex items-center gap-3 rounded-lg border border-border p-3"><Skeleton className="h-8 w-12" /><div className="flex-1 space-y-1.5"><Skeleton className="h-4 w-2/5" /><Skeleton className="h-3 w-3/5" /></div><Skeleton className="h-6 w-20" /></div>)}</div> : closed.length ? <ul className="space-y-2">
          {closedShown.map(row => (
            <li key={row._id} className="flex items-center gap-3 rounded-lg border border-border px-3 py-2.5 transition-colors hover:border-brand-accent/40">
              <span className="w-20 shrink-0 font-display text-sm font-medium tabular-nums text-foreground">{timeOf(row.startAt)}</span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-foreground">{row.playerName}</p>
                <p className="truncate text-xs text-muted-foreground">{row.courtName}{row.durationMinutes ? ` · ${row.durationMinutes} min` : ''} · {String(row.paymentStatus ?? 'unpaid').replaceAll('_', ' ')}</p>
                {row.cancellationReason && <p className="mt-0.5 break-words text-xs text-foreground">Reason: {row.cancellationReason}</p>}
              </div>
              <span className="inline-flex shrink-0 items-center gap-2">
                <StatusPill tone={statusTones[row.status] ?? 'neutral'}>{String(row.status).replaceAll('_', ' ')}</StatusPill>
                {row.status === 'completed' && <Button variant="outline" size="sm" onClick={() => setDialog({ booking: row })}>Manage<span className="sr-only"> {row.playerName}</span></Button>}
              </span>
            </li>
          ))}
          </ul> : <p className="py-6 text-center text-sm text-muted-foreground">Nothing checked out yet today.</p>}
        </CardContent>
        <div className="flex items-center justify-between gap-2 border-t border-border px-4 pt-3 text-xs tabular-nums text-muted-foreground">
          <span>Page {safeClosedPage + 1} of {closedPages}</span>
          <Pager page={safeClosedPage} pageCount={closedPages} onPrev={() => setClosedPage(page => page - 1)} onNext={() => setClosedPage(page => page + 1)} />
        </div>
      </Card>
      </div>

      {dialog && <BookingDialog
        day={new Date()}
        courts={courts.data}
        booking={dialog.booking}
        initial={dialog}
        onClose={() => setDialog(null)}
        onSaved={() => { setDialog(null); bookings.reload(); onChanged?.(); }}
      />}
    </Page>
  );
}
