import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/card';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import StatusPill from '../../components/shared/StatusPill';
import { useApiQuery } from '../../hooks/use-api-query';
import { apiRequest } from '../../lib/api';

export default function MyBookingsPage() {
  const [page, setPage] = useState(1);
  const { data: bookings, meta, loading, error, reload } = useApiQuery(`/bookings?page=${page}&limit=20`);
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
      setMessage('Booking cancelled. Paid bookings are sent for refund review.');
      reload();
    } catch (failure) {
      setMessage(failure.message);
    } finally {
      setSaving(false);
    }
  };
  return (
    <Page>
      <PageHeader eyebrow="Play" title="My Bookings" description="Your reservations and payment status." actions={<Link className="inline-flex h-9 items-center rounded-full bg-primary px-3 text-sm font-medium text-primary-foreground shadow-sm transition-colors hover:bg-primary/80" to="/player/book">Book a court</Link>} />
      {loading && <p className="text-sm text-muted-foreground" role="status">Loading bookings…</p>}
      {error && <p className="flex flex-wrap items-center gap-2 text-sm text-destructive" role="alert">{error} <Button size="sm" variant="outline" onClick={reload}>Retry</Button></p>}
      {message && <p className="rounded-lg border border-brand-accent/20 bg-brand-accent/5 px-3 py-2 text-sm text-muted-foreground" role="status">{message}</p>}
      {!loading && !error && bookings.length === 0 && <p className="text-sm text-muted-foreground">You have no bookings yet.</p>}
      <div className="space-y-3">
      {bookings.map(booking => <Card size="sm" key={booking._id} className="bg-card shadow-sm">
        <CardHeader>
          <CardTitle className="text-base font-semibold">{new Date(booking.startAt).toLocaleString()} · {new Date(booking.endAt).toLocaleTimeString()}</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-muted-foreground">Court #{booking.courtId.slice(-6)} · PHP {booking.amount?.toFixed(2)}</span>
          <StatusPill>{booking.status.replaceAll('_', ' ')}</StatusPill>
          <StatusPill>{booking.paymentStatus.replaceAll('_', ' ')}</StatusPill>
          {['pending', 'confirmed'].includes(booking.status) && <Button size="sm" variant="outline" onClick={() => { setSelected(booking._id); setReason(''); setMessage(''); }}>Cancel booking</Button>}
        </CardContent>
      </Card>)}
      </div>
      {meta && <div className="flex flex-wrap items-center gap-2"><Button size="sm" variant="outline" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</Button><span className="text-sm text-muted-foreground">Page {page}</span><Button size="sm" variant="outline" disabled={page * meta.limit >= meta.total} onClick={() => setPage(page + 1)}>Next</Button></div>}
      {selected && <Card size="sm">
        <CardHeader><CardTitle className="text-base font-semibold">Cancel booking</CardTitle></CardHeader>
        <CardContent>
          <form onSubmit={cancel} className="grid max-w-xl gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="cancel-reason">Cancellation reason</Label>
              <Input id="cancel-reason" required value={reason} onChange={event => setReason(event.target.value)} />
            </div>
            <div className="flex flex-wrap gap-2 pt-1">
              <Button size="sm" disabled={saving || !reason.trim()} type="submit">{saving ? 'Cancelling…' : 'Confirm cancellation'}</Button>
              <Button size="sm" type="button" variant="ghost" disabled={saving} onClick={() => setSelected(null)}>Keep booking</Button>
            </div>
          </form>
        </CardContent>
      </Card>}
    </Page>
  );
}
