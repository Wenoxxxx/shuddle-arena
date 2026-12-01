import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Plus, Wrench, Volleyball } from 'lucide-react';
import { Button } from '../ui/Button';
import { Badge } from '../ui/badge';
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/card';
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { Textarea } from '../ui/textarea';
import { Skeleton } from '../ui/skeleton';
import { FormSelect } from '../ui/FormSelect';
import StatCard from '../dashboard/StatCard';
import StatSkeleton from '../dashboard/StatSkeleton';
import Page from './Page';
import PageHeader from './PageHeader';
import StatusPill from './StatusPill';
import { clock12 } from '../../lib/calendar-date';
import { useEditLock } from '../../hooks/use-edit-lock';
import EditLockNotice from './EditLockNotice';
import CourtDetailsDialog from './CourtDetailsDialog';
import { courtApi } from '../../lib/api';
import { useConfirm } from '../../hooks/use-confirm';

const types = [{ value: 'standard', label: 'Standard' }, { value: 'tournament', label: 'Tournament' }, { value: 'vip', label: 'VIP' }];

const accentOutline = 'border-brand-accent/40 text-brand-accent hover:border-brand-accent hover:bg-brand-accent/10 hover:text-brand-accent';
const cautionButton = 'bg-amber-500/10 text-amber-800 hover:bg-amber-500/20 hover:text-amber-800 dark:bg-amber-500/15 dark:text-amber-300 dark:hover:bg-amber-500/25 dark:hover:text-amber-300';

const REFRESH_MS = 30000;

/** The one court management page: superadmin, court owner and staff all use it on the same `/courts` endpoints. */
export default function CourtsBoard({ title = 'Courts', description }) {
  const [courts, setCourts] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(null);
  const [managed, setManaged] = useState(null);
  // Adding a court or setting all rates edits no single record, so only single-court edits take a lock.
  const lock = useEditLock(editing?.court ? 'court' : null, editing?.court?._id, editing?.court?.updatedAt);
  const [name, setName] = useState('');
  const [courtNumber, setCourtNumber] = useState('');
  const [type, setType] = useState('standard');
  const [hourlyRate, setHourlyRate] = useState('');
  const [reason, setReason] = useState('');

  const load = useCallback(async () => setCourts((await courtApi.list()).data), []);
  useEffect(() => {
    let active = true;
    courtApi.list().then(({ data }) => { if (active) setCourts(data); })
      .catch(failure => { if (active) setError(failure.message); })
      .finally(() => { if (active) setLoading(false); });
    // Other roles edit the same courts, so keep the cards current while the page is open.
    const refresh = () => { if (document.visibilityState === 'visible') load().catch(() => {}); };
    const timer = window.setInterval(refresh, REFRESH_MS);
    window.addEventListener('focus', refresh);
    return () => { active = false; window.clearInterval(timer); window.removeEventListener('focus', refresh); };
  }, [load]);

  const openAdd = () => {
    setName(''); setCourtNumber(''); setType('standard'); setHourlyRate(''); setReason('');
    setError(''); setEditing({ kind: 'add' });
  };
  const openStatus = (court, status) => {
    setReason(''); setError(''); setEditing({ kind: 'status', court, status });
  };
  const openRate = court => {
    setHourlyRate(court ? String(court.hourlyRate) : '');
    setError(''); setEditing({ kind: 'rate', court });
  };
  const save = async event => {
    event.preventDefault();
    if (editing.kind === 'add' && (!name.trim() || !courtNumber.trim() || hourlyRate === '')) {
      setError('Enter the court name, number and hourly rate.');
      return;
    }
    if (editing.kind === 'rate' && hourlyRate === '') { setError('Enter the hourly rate.'); return; }
    if (editing.kind === 'status' && editing.status !== 'available' && reason.trim().length < 5) {
      setError('Describe the maintenance in at least 5 characters.');
      return;
    }
    const confirmation = editing.kind === 'add'
      ? { title: 'Add this court?', message: 'Add the court to the arena with the hourly rate you entered.', confirmLabel: 'Add court' }
      : editing.kind === 'rate'
        ? { title: 'Update the hourly rate?', message: editing.court ? `Apply the new rate to ${editing.court.name}.` : 'Apply the new hourly rate to every arena court.', confirmLabel: 'Update rate' }
        : { title: 'Change court availability?', message: editing.status === 'available' ? 'Allow new bookings on this court.' : 'Take this court offline for new bookings.', confirmLabel: 'Update availability' };
    if (!await requestConfirm(confirmation)) return;
    setBusy(true);
    try {
      if (editing.kind === 'add') {
        await courtApi.create({ name: name.trim(), courtNumber: courtNumber.trim(), type, hourlyRate: Number(hourlyRate) });
        toast.success('Court added successfully.');
      } else if (editing.kind === 'rate') {
        if (editing.court) {
          await courtApi.setRate(editing.court._id, Number(hourlyRate), editing.court.updatedAt);
          toast.success(`${editing.court.name} hourly rate updated.`);
        } else {
          await courtApi.setAllRates(Number(hourlyRate));
          toast.success('Hourly rate updated for all courts.');
        }
      } else {
        await courtApi.setStatus(editing.court._id, { status: editing.status, ...(editing.status !== 'available' && { statusNote: reason.trim() }) }, editing.court.updatedAt);
        toast.success(editing.status === 'available' ? 'Court is available again.' : 'Court taken offline.');
      }
      await load();
      setEditing(null); setError('');
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  };

  const [requestConfirm, confirmDialog] = useConfirm();

  return <Page>
    {confirmDialog}
    <PageHeader title={title} description={description} actions={<Button onClick={openAdd}><Plus size={16} /> Add court</Button>} />
    {error && !editing && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <div className="grid gap-4 sm:grid-cols-3">
      {loading ? [["Total courts", Volleyball], ["Available", Volleyball], ["Offline / maintenance", Wrench]].map(([title, icon]) => <StatSkeleton key={title} title={title} icon={icon} />) : <>
      <StatCard title="Total courts" value={courts.length} icon={Volleyball} accent="green" />
      <StatCard title="Available" value={courts.filter(court => court.status === 'available').length} icon={Volleyball} accent="teal" />
      <StatCard title="Offline / maintenance" value={courts.filter(court => ['maintenance', 'inactive'].includes(court.status)).length} icon={Wrench} accent="amber" />
      </>}
    </div>
    <Card>
      <CardHeader>
        <CardTitle>Arena courts</CardTitle>
        <CardDescription className="flex flex-wrap items-center gap-2">Rates and availability for every playable court. <Badge variant="secondary" className="tabular-nums">{courts.length} courts</Badge></CardDescription>
        <CardAction><Button variant="outline" size="sm" className="hover:border-brand-accent/60 hover:text-brand-accent" disabled={courts.length === 0} onClick={() => openRate(null)}>Set rate for all</Button></CardAction>
      </CardHeader>
      <CardContent>
        {loading ? <div role="status" aria-label="Loading courts" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{Array.from({ length: 4 }, (_, index) => <Card key={index} size="sm" aria-hidden="true"><CardContent className="space-y-3"><Skeleton className="h-5 w-2/5" /><Skeleton className="h-3 w-3/5" /><Skeleton className="h-8 w-1/2" /><Skeleton className="h-9 w-full" /></CardContent></Card>)}</div>
          : courts.length ? <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{courts.map(court => {
            const offline = ['maintenance', 'inactive'].includes(court.status);
            return <Card key={court._id} size="sm" className="min-w-0">
            <CardHeader>
              <CardTitle className="font-display text-lg">{court.name}</CardTitle>
              <CardDescription className="capitalize">Court {court.courtNumber} · {court.type}{court.openTime && <span className="normal-case tabular-nums"> · {clock12(court.openTime)}–{clock12(court.closeTime)}</span>}</CardDescription>
              <CardAction><StatusPill tone={court.status === 'available' ? 'success' : court.status === 'booked' ? 'info' : 'warning'}>{court.status}</StatusPill></CardAction>
            </CardHeader>
            <CardContent className="flex flex-1 flex-col gap-1">
              <p className="font-display text-2xl font-semibold tabular-nums text-foreground">₱{Number(court.hourlyRate).toLocaleString()}<span className="ml-1 text-xs font-normal text-muted-foreground">/ hour</span></p>
              {court.statusNote && court.status !== 'available' && <p className="line-clamp-2 text-xs text-muted-foreground">Reason: {court.statusNote}</p>}
              <div className="mt-auto grid grid-cols-[repeat(auto-fit,minmax(6.5rem,1fr))] gap-2 pt-4">
                {offline && <Button size="sm" className="col-span-full" onClick={() => openStatus(court, 'available')}>Make available</Button>}
                <Button size="sm" variant={offline ? 'outline' : 'default'} className={offline ? accentOutline : undefined} onClick={() => setManaged(court)}>Edit details</Button>
                <Button size="sm" variant="outline" className={accentOutline} onClick={() => openRate(court)}>Set rate</Button>
                {!offline && <>
                  <Button size="sm" variant="ghost" className={cautionButton} onClick={() => openStatus(court, 'maintenance')}>Maintenance</Button>
                  <Button size="sm" variant="destructive" onClick={() => openStatus(court, 'inactive')}>Disable</Button>
                </>}
              </div>
            </CardContent>
          </Card>;
          })}</div>
          : <p className="py-8 text-center text-sm text-muted-foreground">No courts added yet. Add Court 1 to get started.</p>}
      </CardContent>
    </Card>
    <Dialog open={Boolean(editing)} onOpenChange={open => { if (!open && !busy) setEditing(null); }}>
      <DialogContent className="max-w-xl">
        {editing && <form onSubmit={save} noValidate>
          <DialogHeader>
            <DialogTitle>{editing.kind === 'add' ? 'Add court' : editing.kind === 'rate' ? editing.court ? `Set rate for ${editing.court.name}` : 'Set rate for all courts' : `${editing.status === 'available' ? 'Restore' : editing.status === 'maintenance' ? 'Set maintenance for' : 'Disable'} ${editing.court.name}`}</DialogTitle>
            <DialogDescription>{editing.kind === 'add' ? 'Add a playable court to the arena.' : editing.kind === 'rate' ? editing.court ? 'Change the hourly rate for this court only.' : `Apply the same hourly rate to all ${courts.length} courts.` : 'Update court availability for bookings.'}</DialogDescription>
          </DialogHeader>
          <DialogBody>
            <EditLockNotice lock={lock} />
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            {editing.kind === 'add' && <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-2"><Label htmlFor="court-name">Court name</Label><Input id="court-name" required maxLength={255} value={name} onChange={event => setName(event.target.value)} placeholder="Court 1" /></div>
              <div className="grid gap-2"><Label htmlFor="court-number">Court number</Label><Input id="court-number" required maxLength={50} value={courtNumber} onChange={event => setCourtNumber(event.target.value)} placeholder="1" /></div>
              <div className="grid gap-2"><Label>Type</Label><FormSelect label="Court type" value={type} onValueChange={setType} options={types} /></div>
              <div className="grid gap-2"><Label htmlFor="court-rate">Hourly rate (₱)</Label><Input id="court-rate" required type="number" min="0" max="1000000" step="0.01" value={hourlyRate} onChange={event => setHourlyRate(event.target.value)} /></div>
            </div>}
            {editing.kind === 'rate' && <div className="grid gap-2"><Label htmlFor="court-rate">Hourly rate (₱)</Label><Input id="court-rate" required type="number" min="0" max="1000000" step="0.01" value={hourlyRate} onChange={event => setHourlyRate(event.target.value)} /></div>}
            {editing.kind === 'status' && editing.status !== 'available' && <div className="grid gap-2"><Label htmlFor="court-reason">Reason</Label><Textarea id="court-reason" required minLength={5} maxLength={1000} value={reason} onChange={event => setReason(event.target.value)} placeholder="Describe maintenance or why the court is unavailable" /></div>}
            {editing.kind === 'status' && editing.status === 'available' && <p className="text-sm text-muted-foreground">Players will be able to book {editing.court.name} again.</p>}
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={() => setEditing(null)}>Cancel</Button>
            <Button type="submit" variant={editing.kind === 'status' && editing.status === 'inactive' ? 'destructive' : 'default'} disabled={busy || !lock.canEdit}>{busy ? 'Saving…' : editing.kind === 'add' ? 'Add court' : editing.kind === 'rate' ? 'Save rate' : 'Confirm'}</Button>
          </DialogFooter>
        </form>}
      </DialogContent>
    </Dialog>
    {managed && <CourtDetailsDialog court={managed} onClose={() => setManaged(null)} onSaved={(message = 'Court details saved.') => { setManaged(null); toast.success(message); load().catch(failure => setError(failure.message)); }} />}
  </Page>;
}
