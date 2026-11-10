import { useState } from 'react';
import { Clock3, Plus, Wrench } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/card';
import { Skeleton } from '../../components/ui/skeleton';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { FormSelect } from '../../components/ui/FormSelect';
import StatCard from '../../components/dashboard/StatCard';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import StatusPill from '../../components/shared/StatusPill';
import DataTable from '../../components/shared/DataTable';
import CourtHoursDialog from '../../components/shared/CourtHoursDialog';
import { useApiQuery } from '../../hooks/use-api-query';
import { courtApi } from '../../lib/api';

const statusTones = { available: 'success', booked: 'info', maintenance: 'warning', inactive: 'danger' };
const statusOptions = ['available', 'maintenance', 'inactive'].map(value => ({ value, label: value }));

export default function CourtsPage() {
  const courts = useApiQuery('/courts/all');
  const [hoursCourt, setHoursCourt] = useState(null);
  const [statusCourt, setStatusCourt] = useState(null);
  const [rateCourt, setRateCourt] = useState(null);
  const [error, setError] = useState('');

  const addCourt = async () => {
    setError('');
    try {
      await courtApi.add();
      courts.reload();
    } catch (failure) {
      setError(failure.message);
    }
  };

  return (
    <Page>
      <PageHeader
        title="Courts"
        description="Set up courts, opening hours, and maintenance status."
        actions={<Button variant="outline" className="w-fit rounded-full" onClick={addCourt}><Plus size={16} /> Add court</Button>}
      />
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

      <div className="grid gap-4 sm:grid-cols-3">
        {courts.loading ? [["Total courts", Clock3], ["Available", Clock3], ["Offline", Wrench]].map(([title, icon]) => <StatCard key={title} title={title} icon={icon} />) : <>
          <StatCard title="Total courts" value={courts.data.length} icon={Clock3} accent="green" />
          <StatCard title="Available" value={courts.data.filter(court => court.status === 'available').length} icon={Clock3} accent="teal" trendLabel="ready for bookings" />
          <StatCard title="Offline" value={courts.data.filter(court => ['maintenance', 'inactive'].includes(court.status)).length} icon={Wrench} accent="amber" trendLabel="maintenance + inactive" />
        </>}
      </div>

      <Card className="border-0 bg-card shadow-sm">
        <CardHeader>
          <CardTitle>All courts</CardTitle>
        </CardHeader>
        <CardContent>
          {courts.loading ? <div role="status" aria-label="Loading courts" className="space-y-2">{Array.from({ length: 4 }, (_, index) => <Skeleton key={index} className="h-12 w-full rounded-xl" />)}</div>
            : courts.error ? <p role="alert" className="text-sm text-destructive">{courts.error}</p>
            : courts.data.length ? <DataTable headers={['Court', 'Type', 'Rate', 'Hours', 'Status', { label: 'Actions', align: 'right' }]}>
              {courts.data.map(court => (
                <tr key={court._id} className="transition-colors hover:bg-brand-accent/5">
                  <td className="px-3 py-3 text-sm font-semibold text-foreground">{court.name}<span className="block text-xs font-normal text-muted-foreground">No. {court.courtNumber}{court.statusNote ? ` · ${court.statusNote}` : ''}</span></td>
                  <td className="px-3 py-3 text-sm capitalize text-muted-foreground">{court.type}</td>
                  <td className="px-3 py-3 text-sm tabular-nums text-muted-foreground">₱{Number(court.hourlyRate).toLocaleString()}/hr</td>
                  <td className="px-3 py-3 text-sm tabular-nums text-muted-foreground">{court.openTime ?? '08:00'}–{court.closeTime ?? '22:00'}</td>
                  <td className="px-3 py-3"><StatusPill tone={statusTones[court.status] ?? 'neutral'}>{court.status}</StatusPill></td>
                  <td className="px-3 py-3 text-right">
                    <span className="inline-flex gap-3">
                      <Button variant="link" size="sm" className="h-auto p-0 text-brand-accent" onClick={() => setHoursCourt(court)}>Hours</Button>
                      <Button variant="link" size="sm" className="h-auto p-0 text-brand-accent" onClick={() => setRateCourt(court)}>Rate</Button>
                      <Button variant="link" size="sm" className="h-auto p-0 text-brand-accent" onClick={() => setStatusCourt(court)}>Status</Button>
                    </span>
                  </td>
                </tr>
              ))}
            </DataTable> : <p className="py-8 text-center text-sm text-muted-foreground">No courts set up yet.</p>}
        </CardContent>
      </Card>

      {hoursCourt && <CourtHoursDialog court={hoursCourt} onClose={() => setHoursCourt(null)} onSaved={() => { setHoursCourt(null); courts.reload(); }} />}
      {statusCourt && <StatusDialog court={statusCourt} onClose={() => setStatusCourt(null)} onSaved={() => { setStatusCourt(null); courts.reload(); }} />}
      {rateCourt && <RateDialog court={rateCourt} onClose={() => setRateCourt(null)} onSaved={() => { setRateCourt(null); courts.reload(); }} />}
    </Page>
  );
}

function RateDialog({ court, onClose, onSaved }) {
  const [rate, setRate] = useState(String(court.hourlyRate ?? ''));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async event => {
    event.preventDefault();
    const hourlyRate = Number(rate);
    if (!Number.isFinite(hourlyRate) || hourlyRate < 0 || hourlyRate > 1000000) { setError('Enter a rate from 0 to 1,000,000.'); return; }
    setBusy(true);
    setError('');
    try {
      await courtApi.setRate(court._id, hourlyRate);
      onSaved();
    } catch (failure) {
      setError(failure.message);
      setBusy(false);
    }
  };

  return <div className="fixed inset-0 z-[100] flex items-center justify-center bg-background/70 p-4 backdrop-blur-sm" onMouseDown={event => { if (event.target === event.currentTarget && !busy) onClose(); }}>
    <div role="alertdialog" aria-modal="true" aria-labelledby="court-rate-title" className="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-2xl">
      <h2 id="court-rate-title" className="font-display text-xl font-bold text-foreground">{court.name} rate</h2>
      <form onSubmit={submit} className="mt-4 space-y-4">
        <div className="space-y-1.5"><Label htmlFor="court-rate">Hourly rate (₱)</Label><Input id="court-rate" type="number" min="0" max="1000000" step="0.01" value={rate} onChange={event => setRate(event.target.value)} /></div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" className="rounded-full" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button type="submit" className="rounded-full bg-brand-accent text-white hover:bg-[#094d12]" disabled={busy}>{busy ? 'Saving…' : 'Save rate'}</Button>
        </div>
      </form>
    </div>
  </div>;
}

function StatusDialog({ court, onClose, onSaved }) {
  const [status, setStatus] = useState(court.status === 'booked' ? 'available' : court.status);
  const [note, setNote] = useState(court.statusNote ?? '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [dialogNode, setDialogNode] = useState(null);

  const submit = async event => {
    event.preventDefault();
    if (status !== 'available' && !note.trim()) { setError('Add a reason for taking the court offline.'); return; }
    setBusy(true);
    setError('');
    try {
      await courtApi.setStatus(court._id, { status, ...(status === 'available' ? {} : { statusNote: note.trim() }) });
      onSaved();
    } catch (failure) {
      setError(failure.message);
      setBusy(false);
    }
  };

  return <div className="fixed inset-0 z-[100] flex items-center justify-center bg-background/70 p-4 backdrop-blur-sm" onMouseDown={event => { if (event.target === event.currentTarget && !busy) onClose(); }}>
    <div ref={setDialogNode} role="alertdialog" aria-modal="true" aria-labelledby="court-status-title" className="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-2xl">
      <h2 id="court-status-title" className="font-display text-xl font-bold text-foreground">{court.name} status</h2>
      <form onSubmit={submit} className="mt-4 space-y-4">
        <div className="space-y-1.5"><Label>Status</Label><FormSelect label="Court status" value={status} onValueChange={setStatus} options={statusOptions} portalContainer={dialogNode} /></div>
        {status !== 'available' && <div className="space-y-1.5"><Label htmlFor="court-status-note">Reason</Label><Input id="court-status-note" value={note} onChange={event => setNote(event.target.value)} maxLength={1000} placeholder="Net replacement until Friday" /></div>}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" className="rounded-full" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button type="submit" className="rounded-full bg-brand-accent text-white hover:bg-[#094d12]" disabled={busy}>{busy ? 'Saving…' : 'Save status'}</Button>
        </div>
      </form>
    </div>
  </div>;
}
