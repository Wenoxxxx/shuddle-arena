import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/card';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import { useApiQuery } from '../../hooks/use-api-query';
import { apiRequest } from '../../lib/api';

export default function BookCourtsPage() {
  const [page, setPage] = useState(1);
  const { data: courts, meta, loading, error, reload } = useApiQuery(`/courts?page=${page}&limit=12`);
  const [selected, setSelected] = useState(null);
  const [startAt, setStartAt] = useState('');
  const [endAt, setEndAt] = useState('');
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const reserve = async (event) => {
    event.preventDefault();
    setSaving(true);
    setMessage('');
    try {
      await apiRequest('/bookings', { method: 'POST', body: { courtId: selected._id, startAt: new Date(startAt).toISOString(), endAt: new Date(endAt).toISOString() } });
      setMessage('Booking requested. View it in My Bookings.');
      setSelected(null);
    } catch (failure) {
      setMessage(failure.message);
    } finally {
      setSaving(false);
    }
  };
  return (
    <Page>
      <PageHeader eyebrow="Play" title="Book a Court" description="Choose a court and request a session. Times use your local timezone." />
      {loading && <p role="status">Loading courts?</p>}
      {error && <p role="alert">{error} <Button onClick={reload}>Retry</Button></p>}
      {message && <p role="status">{message} <Link to="/player/bookings">My Bookings</Link></p>}
      {!loading && !error && courts.length === 0 && <p>No courts are available yet.</p>}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {courts.map(court => (
          <Card key={court._id}>
            <CardHeader><CardTitle>{court.name}</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              <p>{court.type} ? PHP {court.hourlyRate ?? '?'} / hour</p>
              <p className="text-sm text-muted-foreground">Availability is checked when you submit your booking.</p>
              <Button disabled={court.hourlyRate == null} onClick={() => { setSelected(court); setMessage(''); }}>Choose time</Button>
            </CardContent>
          </Card>
        ))}
      </div>
      {meta && <div className="flex items-center gap-3"><Button disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</Button><span>Page {page}</span><Button disabled={page * meta.limit >= meta.total} onClick={() => setPage(page + 1)}>Next</Button></div>}
      {selected && <Card><CardHeader><CardTitle>Book {selected.name}</CardTitle></CardHeader><CardContent>
        <form onSubmit={reserve} className="space-y-3">
          <Label htmlFor="booking-start">Start</Label><Input id="booking-start" type="datetime-local" required value={startAt} onChange={event => setStartAt(event.target.value)} />
          <Label htmlFor="booking-end">End</Label><Input id="booking-end" type="datetime-local" required value={endAt} onChange={event => setEndAt(event.target.value)} />
          <p className="text-sm text-muted-foreground">Sessions must be 30 minutes to 8 hours. The server calculates the final price.</p>
          <Button type="submit" disabled={saving}>{saving ? 'Reserving?' : 'Request booking'}</Button>
          <Button type="button" variant="ghost" disabled={saving} onClick={() => setSelected(null)}>Close</Button>
        </form>
      </CardContent></Card>}
    </Page>
  );
}
