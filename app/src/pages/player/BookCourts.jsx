import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/card';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import Pager from '../../components/shared/Pager';
import { useApiQuery } from '../../hooks/use-api-query';
import { apiRequest } from '../../lib/api';

export default function BookCourtsPage() {
  const [page, setPage] = useState(1);
  const { data: courts, meta, loading, error, reload } = useApiQuery(`/courts?page=${page}&limit=12`);
  const [selected, setSelected] = useState(null);
  const [startAt, setStartAt] = useState('');
  const [endAt, setEndAt] = useState('');
  const [message, setMessage] = useState('');
  const [failed, setFailed] = useState(false);
  const [blockUrl, setBlockUrl] = useState('');
  const [saving, setSaving] = useState(false);
  const reserve = async (event) => {
    event.preventDefault();
    setSaving(true);
    setMessage('');
    setFailed(false);
    setBlockUrl('');
    try {
      const start = new Date(startAt).toISOString();
      const end = new Date(endAt).toISOString();
      await apiRequest('/bookings', { method: 'POST', body: { courtId: selected._id, startAt: start, endAt: end } });
      setMessage('Booking requested. View it in My Bookings.');
      setSelected(null);
    } catch (failure) {
      setFailed(true);
      // Other players' bookings are private, so a taken slot is only known once the server answers.
      setMessage(failure.code === 'CONFLICT' ? `${failure.message}. Pick a different time or court.` : failure.message);
      setBlockUrl(failure.code === 'TOURNAMENT_BLOCKED' ? failure.details?.actionUrl : '');
    } finally {
      setSaving(false);
    }
  };
  return (
    <Page>
      <PageHeader eyebrow="Play" title="Book a Court" description="Choose a court and request a session. Times use your local timezone." />
      {loading && <p className="text-sm text-muted-foreground" role="status">Loading courts…</p>}
      {error && <p className="flex flex-wrap items-center gap-2 text-sm text-destructive" role="alert">{error} <Button size="sm" variant="outline" onClick={reload}>Retry</Button></p>}
      {message && (failed ? <p className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert">
        {message}{blockUrl ? <> <Link className="font-medium underline" to={blockUrl}>View tournament schedule</Link></> : null}
      </p> : <p className="rounded-lg border border-brand-accent/20 bg-brand-accent/5 px-3 py-2 text-sm text-muted-foreground" role="status">
        {message} <Link className="font-medium text-brand-accent hover:underline" to="/player/bookings">My Bookings</Link>
      </p>)}
      {!loading && !error && courts.length === 0 && <p className="text-sm text-muted-foreground">No courts are available yet.</p>}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {courts.map(court => (
          <Card size="sm" key={court._id} className="bg-card shadow-sm">
            <CardHeader>
              <CardTitle className="text-base font-semibold">{court.name}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="text-sm font-medium capitalize">{court.type} · PHP {court.hourlyRate ?? '?'} / hour</p>
              <p className="text-xs leading-relaxed text-muted-foreground">Availability is checked when you submit your booking.</p>
              <Button size="sm" disabled={court.hourlyRate == null} onClick={() => { setSelected(court); setMessage(''); }}>Choose time</Button>
            </CardContent>
          </Card>
        ))}
      </div>
      {meta && <div className="flex flex-wrap items-center gap-2"><Pager page={page - 1} pageCount={Math.max(1, Math.ceil(meta.total / meta.limit))} onPrev={() => setPage(page - 1)} onNext={() => setPage(page + 1)} label={`Page ${page}`} /></div>}
      {selected && <Card size="sm">
        <CardHeader>
          <CardTitle className="text-base font-semibold">Book {selected.name}</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={reserve} className="grid max-w-xl gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="booking-start">Start</Label>
              <Input id="booking-start" type="datetime-local" required value={startAt} onChange={event => setStartAt(event.target.value)} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="booking-end">End</Label>
              <Input id="booking-end" type="datetime-local" required value={endAt} onChange={event => setEndAt(event.target.value)} />
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">Sessions must be 30 minutes to 8 hours. The server calculates the final price.</p>
            <div className="flex flex-wrap gap-2 pt-1">
              <Button size="sm" type="submit" disabled={saving}>{saving ? 'Reserving…' : 'Request booking'}</Button>
              <Button size="sm" type="button" variant="ghost" disabled={saving} onClick={() => setSelected(null)}>Close</Button>
            </div>
          </form>
        </CardContent>
      </Card>}
    </Page>
  );
}
