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
      <PageHeader eyebrow="Play" title="My Bookings" description="Your reservations and payment status." actions={<Link to="/player/book">Book a court</Link>} />
      {loading && <p role="status">Loading bookings?</p>}
      {error && <p role="alert">{error} <Button onClick={reload}>Retry</Button></p>}
      {message && <p role="status">{message}</p>}
      {!loading && !error && bookings.length === 0 && <p>You have no bookings yet.</p>}
      {bookings.map(booking => <Card key={booking._id}>
        <CardHeader><CardTitle>{new Date(booking.startAt).toLocaleString()} ? {new Date(booking.endAt).toLocaleTimeString()}</CardTitle></CardHeader>
        <CardContent className="flex flex-wrap items-center gap-3">
          <span>Court #{booking.courtId.slice(-6)} ? PHP {booking.amount?.toFixed(2)}</span>
          <StatusPill>{booking.status.replaceAll('_', ' ')}</StatusPill><StatusPill>{booking.paymentStatus.replaceAll('_', ' ')}</StatusPill>
          {['pending', 'confirmed'].includes(booking.status) && <Button variant="outline" onClick={() => { setSelected(booking._id); setReason(''); setMessage(''); }}>Cancel booking</Button>}
        </CardContent>
      </Card>)}
      {meta && <div className="flex items-center gap-3"><Button disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</Button><span>Page {page}</span><Button disabled={page * meta.limit >= meta.total} onClick={() => setPage(page + 1)}>Next</Button></div>}
      {selected && <form onSubmit={cancel} className="space-y-3"><Label htmlFor="cancel-reason">Cancellation reason</Label><Input id="cancel-reason" required value={reason} onChange={event => setReason(event.target.value)} /><Button disabled={saving || !reason.trim()} type="submit">{saving ? 'Cancelling?' : 'Confirm cancellation'}</Button><Button type="button" variant="ghost" disabled={saving} onClick={() => setSelected(null)}>Keep booking</Button></form>}
    </Page>
  );
}
