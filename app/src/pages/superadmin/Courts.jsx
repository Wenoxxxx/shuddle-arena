import { useEffect, useState } from 'react';
import { Plus, Wrench, Volleyball } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/card';
import { Skeleton } from '../../components/ui/skeleton';
import { FormSelect } from '../../components/ui/FormSelect';
import StatCard from '../../components/dashboard/StatCard';
import StatSkeleton from '../../components/dashboard/StatSkeleton';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import StatusPill from '../../components/shared/StatusPill';
import { adminApi } from '../../lib/api';

const types = [{ value: 'standard', label: 'Standard' }, { value: 'tournament', label: 'Tournament' }, { value: 'vip', label: 'VIP' }];

export default function CourtsPage() {
  const [facility, setFacility] = useState(null);
  const [courts, setCourts] = useState([]);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [dialogNode, setDialogNode] = useState(null);
  const [editing, setEditing] = useState(null);
  const [name, setName] = useState('');
  const [courtNumber, setCourtNumber] = useState('');
  const [type, setType] = useState('standard');
  const [hourlyRate, setHourlyRate] = useState('');
  const [reason, setReason] = useState('');

  const load = async () => {
    const { data } = await adminApi.courts();
    setFacility(data.facility);
    setCourts(data.courts);
  };
  useEffect(() => {
    let active = true;
    adminApi.courts().then(({ data }) => { if (active) { setFacility(data.facility); setCourts(data.courts); } })
      .catch(failure => { if (active) setError(failure.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    if (!dialogNode) return;
    if (editing && !dialogNode.open) dialogNode.showModal();
    if (!editing && dialogNode.open) dialogNode.close();
  }, [editing, dialogNode]);

  const openAdd = () => {
    setName(''); setCourtNumber(''); setType('standard'); setHourlyRate(''); setReason('');
    setError(''); setMessage(''); setEditing({ kind: 'add' });
  };
  const openStatus = (court, status) => {
    setReason(''); setError(''); setMessage(''); setEditing({ kind: 'status', court, status });
  };
  const openRate = court => {
    setHourlyRate(court ? String(court.hourlyRate) : '');
    setError(''); setMessage(''); setEditing({ kind: 'rate', court });
  };
  const save = async event => {
    event.preventDefault();
    setBusy(true);
    try {
      if (editing.kind === 'add') {
        await adminApi.createCourt({ name: name.trim(), courtNumber: courtNumber.trim(), type, hourlyRate: Number(hourlyRate) });
        setMessage('Court added successfully.');
      } else if (editing.kind === 'rate') {
        if (editing.court) {
          await adminApi.setCourtRate(editing.court._id, Number(hourlyRate));
          setMessage(`${editing.court.name} hourly rate updated.`);
        } else {
          await adminApi.setAllCourtRates(Number(hourlyRate));
          setMessage('Hourly rate updated for all courts in this facility.');
        }
      } else {
        await adminApi.setCourtStatus(editing.court._id, { status: editing.status, ...(editing.status !== 'available' && { statusNote: reason.trim() }) });
        setMessage(editing.status === 'available' ? 'Court is available again.' : 'Court taken offline.');
      }
      await load();
      setEditing(null); setError('');
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  };

  return <Page>
    <PageHeader title="Courts" description="Manage playable courts inside your facility and take them offline for maintenance." actions={facility && <Button onClick={openAdd}><Plus size={16} /> Add court</Button>} />
    {error && !editing && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {message && <p role="status" className="rounded-xl border border-brand-accent/20 bg-brand-accent/5 p-3 text-sm">{message}</p>}
    <div className="grid gap-4 sm:grid-cols-3">
      {loading ? [["Total courts", Volleyball], ["Available", Volleyball], ["Offline / maintenance", Wrench]].map(([title, icon]) => <StatSkeleton key={title} title={title} icon={icon} />) : <>
      <StatCard title="Total courts" value={courts.length} icon={Volleyball} accent="green" />
      <StatCard title="Available" value={courts.filter(court => court.status === 'available').length} icon={Volleyball} accent="teal" />
      <StatCard title="Offline / maintenance" value={courts.filter(court => ['maintenance', 'inactive'].includes(court.status)).length} icon={Wrench} accent="amber" />
      </>}
    </div>
    <Card><CardHeader className="flex flex-col gap-4 pb-4 sm:flex-row sm:items-start sm:justify-between"><div className="min-w-0"><CardTitle>{facility?.name ?? 'Facility courts'}</CardTitle><p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-1 text-xs font-medium tabular-nums text-muted-foreground"><span className="size-1.5 rounded-full bg-muted-foreground/50" aria-hidden="true" />{courts.length} courts{facility ? ' · ' + facility.name : ''}</p></div>{facility && <Button variant="outline" className="hover:border-brand-accent/60 hover:text-brand-accent" disabled={courts.length === 0} onClick={() => openRate(null)}>Set rate for all</Button>}</CardHeader>
      <CardContent>{loading ? <div role="status" aria-label="Loading courts" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{Array.from({ length: 6 }, (_, index) => <div key={index} aria-hidden="true" className="rounded-xl border border-border bg-background p-5"><div className="flex items-start justify-between gap-3"><div className="flex-1 space-y-2"><Skeleton className="h-5 w-2/5" /><Skeleton className="h-3 w-3/5" /></div><Skeleton className="h-6 w-20 rounded-full" /></div><Skeleton className="mt-4 h-3 w-1/3" /><Skeleton className="mt-5 h-9 w-full" /></div>)}</div> : <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{courts.map(court => <div key={court._id} className="flex min-w-0 flex-col rounded-xl border border-border bg-background p-5 transition-colors hover:border-brand-accent/40">
        <div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="font-display text-lg font-semibold">{court.name}</h3><p className="text-xs text-muted-foreground">Court {court.courtNumber} · {court.type}</p></div><StatusPill tone={court.status === 'available' ? 'success' : 'warning'}>{court.status}</StatusPill></div>
        <p className="mt-4 text-sm text-muted-foreground">₱{Number(court.hourlyRate).toLocaleString()} / hour</p>
        {court.statusNote && court.status !== 'available' && <p className="mt-2 text-sm text-muted-foreground">Reason: {court.statusNote}</p>}
        <div className="mt-auto flex flex-wrap gap-2 pt-5"><Button size="sm" variant="outline" className="hover:border-brand-accent/60 hover:text-brand-accent" onClick={() => openRate(court)}>Set rate</Button>{court.status === 'available' || court.status === 'booked' ? <><Button size="sm" variant="outline" className="hover:border-brand-accent/60 hover:text-brand-accent" onClick={() => openStatus(court, 'maintenance')}>Set maintenance</Button><Button size="sm" variant="destructive" onClick={() => openStatus(court, 'inactive')}>Disable</Button></> : <Button size="sm" variant="outline" className="hover:border-brand-accent/60 hover:text-brand-accent" onClick={() => openStatus(court, 'available')}>Make available</Button>}</div>
      </div>)}</div>}{facility && courts.length === 0 && !loading && <p className="py-8 text-center text-sm text-muted-foreground">No courts added yet. Add Court 1 to get started.</p>}</CardContent>
    </Card>
    <dialog ref={setDialogNode} aria-labelledby="court-dialog-title" onClose={() => setEditing(null)} onCancel={event => { if (busy) event.preventDefault(); }} className="m-auto w-[calc(100%-2rem)] max-w-xl overflow-visible rounded-2xl border border-border bg-card p-0 text-card-foreground shadow-2xl backdrop:bg-background/70 backdrop-blur-sm">
      {editing && <div className="max-h-[calc(100vh-2rem)] overflow-y-auto rounded-2xl"><div className="border-b border-border px-6 py-5"><h2 id="court-dialog-title" className="font-display text-xl font-semibold">{editing.kind === 'add' ? 'Add court' : editing.kind === 'rate' ? editing.court ? `Set rate for ${editing.court.name}` : 'Set rate for all courts' : `${editing.status === 'available' ? 'Restore' : editing.status === 'maintenance' ? 'Set maintenance for' : 'Disable'} ${editing.court.name}`}</h2><p className="mt-1 text-sm text-muted-foreground">{editing.kind === 'add' ? `Add a playable court inside ${facility?.name}.` : editing.kind === 'rate' ? editing.court ? 'Change hourly rate for this court only.' : `Apply same hourly rate to all ${courts.length} courts in ${facility?.name}.` : 'Update court availability for bookings.'}</p></div><div className="px-6 py-5">
        {error && <p role="alert" className="mb-4 text-sm text-destructive">{error}</p>}
        <form onSubmit={save} className="grid gap-4">{editing.kind === 'add' ? <>
          <label className="grid gap-2 text-sm font-medium">Court name<input required maxLength={255} value={name} onChange={event => setName(event.target.value)} placeholder="Court 1" className="rounded-lg border border-border bg-background p-2.5" /></label>
          <label className="grid gap-2 text-sm font-medium">Court number<input required maxLength={50} value={courtNumber} onChange={event => setCourtNumber(event.target.value)} placeholder="1" className="rounded-lg border border-border bg-background p-2.5" /></label>
          <div className="grid gap-2 text-sm font-medium"><span>Type</span><FormSelect label="Court type" value={type} onValueChange={setType} options={types} portalContainer={dialogNode} /></div>
          <label className="grid gap-2 text-sm font-medium">Hourly rate (₱)<input required type="number" min="0" max="1000000" step="0.01" value={hourlyRate} onChange={event => setHourlyRate(event.target.value)} className="rounded-lg border border-border bg-background p-2.5" /></label>
        </> : editing.kind === 'rate' ? <label className="grid gap-2 text-sm font-medium">Hourly rate (₱)<input required type="number" min="0" max="1000000" step="0.01" value={hourlyRate} onChange={event => setHourlyRate(event.target.value)} className="rounded-lg border border-border bg-background p-2.5" /></label> : editing.status !== 'available' && <label className="grid gap-2 text-sm font-medium">Reason<textarea required minLength={5} maxLength={1000} value={reason} onChange={event => setReason(event.target.value)} placeholder="Describe maintenance or why court is unavailable" className="rounded-lg border border-border bg-background p-3" /></label>}
          <div className="flex flex-wrap gap-2"><Button type="submit" disabled={busy}>{busy ? 'Saving…' : editing.kind === 'add' ? 'Add court' : editing.kind === 'rate' ? 'Save rate' : 'Confirm'}</Button><Button type="button" variant="outline" disabled={busy} onClick={() => setEditing(null)}>Cancel</Button></div>
        </form>
      </div></div>}
    </dialog>
  </Page>;
}
