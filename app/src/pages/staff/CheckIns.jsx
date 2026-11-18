import { useState } from 'react';
import { CircleCheck, Palette, TicketX, UserCheck } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/card';
import { Skeleton } from '../../components/ui/skeleton';
import { FormSelect } from '../../components/ui/FormSelect';
import StatCard from '../../components/dashboard/StatCard';
import StatSkeleton from '../../components/dashboard/StatSkeleton';
import BookingDialog from '../../components/shared/BookingDialog';
import BookingPaymentConfirmDialog from '../../components/shared/BookingPaymentConfirmDialog';
import DataTable from '../../components/shared/DataTable';
import Pager from '../../components/shared/Pager';
import Page from '../../components/shared/Page';
import StatusPill from '../../components/shared/StatusPill';
import { useApiQuery } from '../../hooks/use-api-query';
import { apiRequest, bookingApi } from '../../lib/api';
import { BOOKING_SWATCHES } from '../../lib/booking-colors';
import { dateKey } from '../../lib/calendar-date';

const timeOf = value => new Date(value).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
const statusTones = { pending: 'warning', confirmed: 'info', checked_in: 'success', completed: 'neutral', no_show: 'danger', cancelled: 'neutral' };
const statusOptions = [{ value: 'all', label: 'All statuses' }, ...['pending', 'confirmed', 'checked_in', 'completed', 'no_show', 'cancelled'].map(status => ({ value: status, label: status.replaceAll('_', ' ') }))];

const nextAction = status => status === 'pending' ? { action: 'confirm', label: 'Confirm' } : status === 'confirmed' ? { action: 'check-in', label: 'Check in' } : status === 'checked_in' ? { action: 'check-out', label: 'Check out' } : null;

export function CheckInsBoard({ onChanged }) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [dialog, setDialog] = useState(null);
  const [busyId, setBusyId] = useState('');
  const [error, setError] = useState('');
  const [queuePage, setQueuePage] = useState(0);
  const [closedPage, setClosedPage] = useState(0);
  const [colorFor, setColorFor] = useState(null);
  const [paymentConfirmation, setPaymentConfirmation] = useState(null);
  const day = dateKey(new Date());
  const courts = useApiQuery('/courts/all');
  const bookings = useApiQuery(`/bookings?date=${day}&limit=100`);
  const loading = courts.loading || bookings.loading;

  const setColor = async (booking, color) => {
    setBusyId(booking._id);
    setError('');
    try {
      await bookingApi.setColor(booking._id, color);
      setColorFor(null);
      bookings.reload();
      onChanged?.();
    } catch (failure) { setError(failure.message); }
    finally { setBusyId(''); }
  };
  const transition = async (booking, action) => {
    setBusyId(booking._id);
    setError('');
    try {
      await apiRequest(`/bookings/${booking._id}/${action}`, { method: 'PATCH', body: {} });
      bookings.reload();
      onChanged?.();
    } catch (failure) { setError(failure.message); }
    finally { setBusyId(''); }
  };
  const confirmPayment = async () => {
    const booking = paymentConfirmation;
    if (!booking) return;
    setBusyId(booking._id);
    setError('');
    try {
      await bookingApi.confirmPayment(booking._id);
      setPaymentConfirmation(null);
      bookings.reload();
      onChanged?.();
    } catch (failure) { setError(failure.message); }
    finally { setBusyId(''); }
  };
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
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {bookings.error && <p role="alert" className="text-sm text-destructive">{bookings.error}</p>}

      <div className="grid gap-4 sm:grid-cols-3">
        {loading ? [["Expected arrivals", UserCheck], ["Checked in", CircleCheck], ["No-shows", TicketX]].map(([title, icon]) => <StatSkeleton key={title} title={title} icon={icon} />) : <>
        <StatCard title="Expected arrivals" value={expected} icon={UserCheck} accent="blue" trendLabel="pending + confirmed" />
        <StatCard title="Checked in" value={checkedIn} icon={CircleCheck} accent="green" trendLabel="on court now" />
        <StatCard title="No-shows" value={noShows} icon={TicketX} accent="amber" trendLabel="needs follow-up" />
        </>}
      </div>

      <div className="grid items-stretch gap-4 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
      <Card className="min-w-0 border-0 bg-card shadow-sm">
        <CardHeader className="flex-col items-stretch gap-3 pb-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div><CardTitle>Arrival Queue</CardTitle><p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-1 text-xs font-medium tabular-nums text-muted-foreground"><span className="size-1.5 rounded-full bg-muted-foreground/50" aria-hidden="true" />{active.length} in queue</p></div>
            <Button className="w-fit bg-brand-accent text-white hover:bg-[#094d12]" onClick={() => setDialog({})}><UserCheck size={16} /> New check-in</Button>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <span>Page {safeQueuePage + 1} of {queuePages} · {active.length} in queue</span>
            <Pager page={safeQueuePage} pageCount={queuePages} onPrev={() => setQueuePage(page => page - 1)} onNext={() => setQueuePage(page => page + 1)} />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="relative min-w-0 flex-1 basis-48 sm:max-w-[280px]"><span className="sr-only">Search player or court</span><input type="search" value={query} onChange={event => { setQuery(event.target.value); setQueuePage(0); }} placeholder="Search player or court" className="w-full rounded-lg border border-border bg-background py-2.5 pl-10 pr-3 text-sm outline-none transition-shadow placeholder:text-muted-foreground/70 focus:border-brand-accent/60 focus:ring-2 focus:ring-brand-accent/20" /></label>
            <div className="flex flex-wrap items-center gap-2 sm:ml-auto"><span className="text-xs font-medium text-muted-foreground">Status</span><div className="w-44"><FormSelect label="Filter queue by status" value={filter} onValueChange={value => { setFilter(value); setQueuePage(0); }} options={statusOptions} /></div></div>
          </div>
        </CardHeader>
        <CardContent className="h-[560px] overflow-y-auto">
          {loading ? <div role="status" aria-label="Loading arrival queue" className="space-y-2">{Array.from({ length: 5 }, (_, index) => <div key={index} className="flex items-center gap-3"><Skeleton className="h-10 w-12" /><div className="flex-1 space-y-1.5"><Skeleton className="h-4 w-2/5" /><Skeleton className="h-3 w-3/5" /></div><Skeleton className="h-6 w-20 rounded-full" /><Skeleton className="h-8 w-20" /></div>)}</div> : active.length ? <>
          <DataTable headers={['Time', 'Player', 'Court', 'Status', 'Payment', { label: 'Actions', align: 'right' }]}>
            {queueShown.map((row, rowIndex) => {
              const action = nextAction(row.status);
              const canConfirmPayment = ['unpaid', 'pending'].includes(row.paymentStatus) && row.amount != null;
              return <tr key={row._id} className="transition-colors hover:bg-brand-accent/5">
                <td className="px-3 py-3"><p className="font-display text-base font-bold tabular-nums text-foreground">{timeOf(row.startAt)}</p><p className="text-xs text-muted-foreground">{row.durationMinutes ?? ''}{row.durationMinutes ? ' min' : ''}</p></td>
                <td className="px-3 py-3 text-sm font-medium text-foreground"><span className="flex items-center gap-2">{BOOKING_SWATCHES.find(swatch => swatch.value === row.color) ? <span className={`size-2.5 shrink-0 rounded-full ${BOOKING_SWATCHES.find(swatch => swatch.value === row.color).dot}`} aria-hidden="true" /> : null}<span className="min-w-0 truncate">{row.playerName}</span></span></td>
                <td className="px-3 py-3 text-sm text-muted-foreground">{row.courtName}</td>
                <td className="px-3 py-3"><StatusPill tone={statusTones[row.status] ?? 'neutral'}>{String(row.status).replaceAll('_', ' ')}</StatusPill></td>
                <td className="px-3 py-3"><StatusPill tone={row.paymentStatus === 'paid' ? 'success' : row.paymentStatus === 'unpaid' ? 'danger' : 'warning'}>{String(row.paymentStatus ?? 'unpaid').replaceAll('_', ' ')}</StatusPill></td>
                <td className="px-3 py-3 text-right"><span className="relative inline-flex gap-1.5">{action && <span className="inline-flex gap-1.5"><Button variant="outline" size="sm" className="rounded-full hover:border-brand-accent/60 hover:text-brand-accent" disabled={busyId === row._id} onClick={() => transition(row, action.action)}>{busyId === row._id ? 'Saving…' : action.label}</Button><Button variant="ghost" size="sm" className="h-8 w-8 rounded-full p-0" aria-label={`Pick color for ${row.playerName}`} aria-expanded={colorFor === row._id} disabled={busyId === row._id} onClick={() => setColorFor(current => current === row._id ? null : row._id)}><Palette size={15} /></Button></span>}{canConfirmPayment && <Button variant="outline" size="sm" className="rounded-full border-brand-accent/30 text-brand-accent hover:bg-brand-accent/5" disabled={busyId === row._id} onClick={() => setPaymentConfirmation(row)}>{row.paymentStatus === 'pending' ? 'Confirm paid' : 'Record cash'}</Button>}{!action && !canConfirmPayment && <span className="text-xs text-muted-foreground">—</span>}{colorFor === row._id && <><span className="fixed inset-0 z-20 cursor-default" onClick={() => setColorFor(null)} aria-hidden="true" /><span role="menu" aria-label={`Pick color for ${row.playerName}`} className={`absolute right-0 z-30 flex gap-1.5 rounded-2xl border border-border bg-card p-2 shadow-xl ${rowIndex >= queueShown.length - 2 ? 'bottom-full mb-2' : 'top-full mt-2'}`}>{BOOKING_SWATCHES.map(swatch => <button key={swatch.value} type="button" role="menuitemradio" aria-checked={row.color === swatch.value} title={swatch.value} aria-label={`Mark ${row.playerName} ${swatch.value}`} disabled={busyId === row._id} onClick={() => setColor(row, swatch.value)} className={`size-7 rounded-full ${swatch.dot} outline-2 outline-offset-2 transition-transform hover:scale-110 ${row.color === swatch.value ? 'outline-brand-accent' : 'outline-transparent'}`} />)}</span></>}</span></td>
              </tr>;
            })}
          </DataTable>
          </> : <p className="py-8 text-center text-sm text-muted-foreground">Queue is clear. No arrivals match.</p>}
        </CardContent>
      </Card>

      <Card className="min-w-0 border-0 bg-card shadow-sm">
        <CardHeader className="flex-col items-stretch gap-3 pb-4">
          <div><CardTitle>Checked Out</CardTitle><p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-1 text-xs font-medium tabular-nums text-muted-foreground"><span className="size-1.5 rounded-full bg-muted-foreground/50" aria-hidden="true" />{closed.length} finished today</p></div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <span>Page {safeClosedPage + 1} of {closedPages} · {closed.length} finished</span>
            <Pager page={safeClosedPage} pageCount={closedPages} onPrev={() => setClosedPage(page => page - 1)} onNext={() => setClosedPage(page => page + 1)} />
          </div>
        </CardHeader>
        <CardContent className="h-[560px] space-y-3 overflow-y-auto">
          {loading ? <div role="status" aria-label="Loading closed bookings" className="space-y-3">{Array.from({ length: 2 }, (_, index) => <div key={index} className="flex items-center gap-3 rounded-2xl border border-border p-4"><div className="flex-1 space-y-1.5"><Skeleton className="h-4 w-2/5" /><Skeleton className="h-3 w-3/5" /></div><Skeleton className="h-6 w-20 rounded-full" /></div>)}</div> : closed.length ? <>
          {closedShown.map(row => (
            <div key={row._id} className="flex flex-col gap-3 rounded-2xl border border-border bg-muted/20 p-4 transition-colors hover:border-brand-accent/40 sm:flex-row sm:items-center">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-foreground">{timeOf(row.startAt)} · {row.courtName} · {row.playerName}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">{row.durationMinutes ? `${row.durationMinutes} min · ` : ''}{String(row.paymentStatus ?? 'unpaid').replaceAll('_', ' ')}</p>
              </div>
              <span className="inline-flex shrink-0 items-center gap-2">
                <StatusPill tone={statusTones[row.status] ?? 'neutral'}>{String(row.status).replaceAll('_', ' ')}</StatusPill>
                {row.status === 'completed' && <Button variant="outline" size="sm" className="rounded-full" disabled={busyId === row._id} onClick={() => transition(row, 'reopen')}>{busyId === row._id ? 'Saving…' : 'Undo'}</Button>}
              </span>
            </div>
          ))}
          </> : <p className="py-6 text-center text-sm text-muted-foreground">Nothing closed out yet today.</p>}
        </CardContent>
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
      {paymentConfirmation && <BookingPaymentConfirmDialog
        booking={paymentConfirmation}
        open
        busy={busyId === paymentConfirmation._id}
        error={error}
        onClose={() => setPaymentConfirmation(null)}
        onConfirm={confirmPayment}
      />}
    </Page>
  );
}
