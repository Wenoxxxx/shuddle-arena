import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { Button } from '../../components/ui/Button';
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../../components/ui/dialog';
import { FormSelect } from '../../components/ui/FormSelect';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/card';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import FilterChips from '../../components/shared/FilterChips';
import Pager from '../../components/shared/Pager';
import CollectionViewToggle from '../../components/shared/CollectionViewToggle';
import StatusPill from '../../components/shared/StatusPill';
import { useCollectionView } from '../../hooks/use-collection-view';
import { useIsMobile } from '../../hooks/use-mobile';
import { useApiQuery } from '../../hooks/use-api-query';
import { apiRequest } from '../../lib/api';
import './booking-calendar.css';

const statusTone = { pending: 'warning', confirmed: 'info', checked_in: 'success', completed: 'neutral', no_show: 'danger', cancelled: 'neutral' };
const paymentTone = { unpaid: 'danger', pending: 'warning', paid: 'success', refunded: 'neutral', partially_refunded: 'neutral' };
const formatDay = value => new Date(value).toLocaleDateString('en-PH', { timeZone: 'Asia/Manila', weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
const formatTime = value => new Date(value).toLocaleTimeString('en-PH', { timeZone: 'Asia/Manila', hour: 'numeric', minute: '2-digit' });

const FILTERS = [['All', ''], ['Pending', 'pending'], ['Confirmed', 'confirmed'], ['Completed', 'completed'], ['Cancelled', 'cancelled'], ['Checked in', 'checked_in'], ['No-show', 'no_show']];
const dayPart = (value, options) => new Date(value).toLocaleDateString('en-PH', { timeZone: 'Asia/Manila', ...options });

const isUpcoming = (booking, now) => ['pending', 'confirmed', 'checked_in'].includes(booking.status) && new Date(booking.endAt).getTime() > now;

/** Phone layout: a dropdown row with the when and where; opening it shows the rest of the desktop card. */
function BookingRow({ booking, onCancel }) {
  return <li><details className="booking-row">
    <summary>
      <span className="booking-row-date"><span>{dayPart(booking.startAt, { weekday: 'short' })}</span><strong>{dayPart(booking.startAt, { day: 'numeric' })}</strong><span>{dayPart(booking.startAt, { month: 'short' })}</span></span>
      <span className="min-w-0">
        <span className="block text-sm font-semibold">{formatTime(booking.startAt)} – {formatTime(booking.endAt)}</span>
        <span className="block break-words text-xs text-muted-foreground">{booking.courtName || `Court #${booking.courtId.slice(-6)}`}</span>
      </span>
      <StatusPill tone={statusTone[booking.status]} className="capitalize">{booking.status.replaceAll('_', ' ')}</StatusPill>
      <ChevronDown size={16} aria-hidden="true" />
    </summary>
    <div className="booking-row-body">
      <dl>
        <div><dt>Date</dt><dd>{formatDay(booking.startAt)}</dd></div>
        <div><dt>Amount</dt><dd className="font-semibold tabular-nums">PHP {booking.amount?.toFixed(2)}</dd></div>
        <div><dt>Payment</dt><dd><StatusPill tone={paymentTone[booking.paymentStatus]} className="capitalize">{booking.paymentStatus.replaceAll('_', ' ')}</StatusPill></dd></div>
      </dl>
      {['pending', 'confirmed'].includes(booking.status) && <Button className="w-full" variant="outline"
        aria-label={`Cancel booking on ${formatDay(booking.startAt)}, ${formatTime(booking.startAt)}`} onClick={onCancel}>Cancel booking</Button>}
    </div>
  </details></li>;
}

/** Splits the loaded page into what is still ahead (soonest first) and everything else. */
function BookingGroups({ bookings, onCancel }) {
  const [now] = useState(() => Date.now());
  const upcoming = bookings.filter(booking => isUpcoming(booking, now)).sort((a, b) => new Date(a.startAt) - new Date(b.startAt));
  const groups = [['Upcoming', upcoming], ['Past and cancelled', bookings.filter(booking => !isUpcoming(booking, now))]];
  return groups.map(([title, rows]) => rows.length > 0 && <section key={title} className="booking-group" aria-label={title}>
    <h2>{title}<span>{rows.length}</span></h2>
    <ul className="grid gap-2">{rows.map(booking => <BookingRow key={booking._id} booking={booking} onCancel={() => onCancel(booking)} />)}</ul>
  </section>);
}

export default function MyBookingsPage() {
  const mobile = useIsMobile();
  const [filter, setFilter] = useState(0);
  const [collectionView, setCollectionView] = useCollectionView('my-bookings');
  const [page, setPage] = useState(1);
  const { data: bookings, meta, loading, error, reload } = useApiQuery(`/bookings?page=${page}&limit=20${FILTERS[filter][1] && `&status=${FILTERS[filter][1]}`}`);
  const [selected, setSelected] = useState(null);
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const cancel = async event => {
    event.preventDefault();
    setSaving(true);
    try {
      await apiRequest(`/bookings/${selected}/cancel`, { method: 'PATCH', body: { reason } });
      setSelected(null);
      toast.success('Booking cancelled. Paid bookings are sent for refund review.');
      reload();
    } catch (failure) {
      setMessage(failure.message);
    } finally {
      setSaving(false);
    }
  };
  const openCancel = booking => { setSelected(booking._id); setReason(''); setMessage(''); };
  const target = bookings.find(booking => booking._id === selected);
  return (
    <Page>
      <PageHeader eyebrow="Play" title="My Bookings" description="Your reservations and payment status." actions={<>
        {bookings.length > 0 && <CollectionViewToggle view={collectionView} onChange={setCollectionView} label="Booking layout" />}
        <Link className="inline-flex h-9 items-center justify-center rounded-full bg-primary px-3 text-sm font-medium text-primary-foreground shadow-sm transition-colors hover:bg-primary/80" to="/player/book">Book a court</Link>
      </>} />
      {mobile ? <FormSelect label="Filter by status" value={String(filter)} onValueChange={value => { setFilter(Number(value)); setPage(1); }}
        options={FILTERS.map(([label], index) => ({ value: String(index), label: index ? label : 'All bookings' }))} />
        : <FilterChips options={FILTERS.map(([label]) => label)} active={filter} onChange={index => { setFilter(index); setPage(1); }} />}
      {loading && <p className="text-sm text-muted-foreground" role="status">Loading bookings…</p>}
      {error && <p className="flex flex-wrap items-center gap-2 text-sm text-destructive" role="alert">{error} <Button size="sm" variant="outline" onClick={reload}>Retry</Button></p>}
      {message && <p className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert">{message}</p>}
      {!loading && !error && bookings.length === 0 && <p className="text-sm text-muted-foreground">{filter ? `No ${FILTERS[filter][0].toLowerCase()} bookings.` : 'You have no bookings yet.'}</p>}
      {mobile && bookings.length > 0 && <BookingGroups bookings={bookings} onCancel={openCancel} />}
      {!mobile && bookings.length > 0 && <div role="list" aria-label="Your bookings" className="card-collection grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4" data-view={collectionView}>
      {bookings.map(booking => <Card role="listitem" size="sm" key={booking._id} className="bg-card shadow-sm">
        <CardHeader>
          <CardTitle><h2 className="text-base font-semibold">{formatDay(booking.startAt)}</h2></CardTitle>
          <p className="text-sm font-medium">{formatTime(booking.startAt)} – {formatTime(booking.endAt)}</p>
        </CardHeader>
        <CardContent className="flex flex-1 flex-col gap-3">
          <dl className="grid gap-y-2 text-sm [&>div]:flex [&>div]:items-center [&>div]:justify-between [&>div]:gap-3 [&_dd]:min-w-0 [&_dd]:text-right [&_dt]:text-muted-foreground">
            <div><dt>Court</dt><dd className="break-words">{booking.courtName || `#${booking.courtId.slice(-6)}`}</dd></div>
            <div><dt>Amount</dt><dd className="font-semibold">PHP {booking.amount?.toFixed(2)}</dd></div>
            <div><dt>Status</dt><dd><StatusPill tone={statusTone[booking.status]} className="inline-block text-xs! capitalize">{booking.status.replaceAll('_', ' ')}</StatusPill></dd></div>
            <div><dt>Payment</dt><dd><StatusPill tone={paymentTone[booking.paymentStatus]} className="inline-block text-xs! capitalize">{booking.paymentStatus.replaceAll('_', ' ')}</StatusPill></dd></div>
          </dl>
          {['pending', 'confirmed'].includes(booking.status) && <Button className="mt-auto w-full" variant="outline" aria-label={`Cancel booking on ${formatDay(booking.startAt)}, ${formatTime(booking.startAt)}`} onClick={() => openCancel(booking)}>Cancel booking</Button>}
        </CardContent>
      </Card>)}
      </div>}
      {meta && <div className="flex flex-wrap items-center gap-2"><Pager page={page - 1} pageCount={Math.max(1, Math.ceil(meta.total / meta.limit))} onPrev={() => setPage(page - 1)} onNext={() => setPage(page + 1)} label={`Page ${page}`} /></div>}
      {selected && <Dialog open onOpenChange={open => { if (!open && !saving) setSelected(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Cancel booking</DialogTitle>
            {target && <DialogDescription>{formatDay(target.startAt)}, {formatTime(target.startAt)} · {target.courtName || 'Court'} · PHP {target.amount?.toFixed(2)}</DialogDescription>}
          </DialogHeader>
          <DialogBody>
            <form onSubmit={cancel} className="grid gap-3" noValidate>
              <div className="grid gap-1.5">
                <Label htmlFor="cancel-reason">Cancellation reason</Label>
                <Input id="cancel-reason" required value={reason} onChange={event => setReason(event.target.value)} />
              </div>
              <Button size="sm" variant="destructive" disabled={saving || !reason.trim()} type="submit">{saving ? 'Cancelling…' : 'Confirm cancellation'}</Button>
              <Button size="sm" type="button" variant="ghost" disabled={saving} onClick={() => setSelected(null)}>Keep booking</Button>
            </form>
          </DialogBody>
        </DialogContent>
      </Dialog>}
    </Page>
  );
}
