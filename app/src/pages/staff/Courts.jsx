import { useState } from 'react';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { FormSelect } from '../../components/ui/FormSelect';
import CourtsBoard from '../../components/shared/CourtsBoard';
import { courtApi } from '../../lib/api';
import { clock12 } from '../../lib/calendar-date';
import { useEditLock } from '../../hooks/use-edit-lock';
import EditLockNotice from '../../components/shared/EditLockNotice';

const statusOptions = ['available', 'maintenance', 'inactive'].map(value => ({ value, label: value }));
const typeOptions = ['standard', 'tournament', 'vip'].map(value => ({ value, label: value }));
const clockOptions = Array.from({ length: 29 }, (_, index) => {
  const minutes = 6 * 60 + index * 30;
  const value = `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
  return { value, label: clock12(value) };
});
// Staff have no bulk rate endpoint, so "Set rate for all" stays superadmin-only.
const api = {
  list: async () => (await courtApi.list()).data,
  create: courtApi.create,
  setRate: courtApi.setRate,
  setStatus: courtApi.setStatus,
};

/** Staff courts: the superadmin court cards plus a details dialog for description and opening hours. */
export default function CourtsPage() {
  const [managed, setManaged] = useState(null);
  const [reloadSignal, setReloadSignal] = useState(0);
  return <>
    <CourtsBoard
      api={api}
      description="Set up courts, opening hours, and maintenance status."
      reloadSignal={reloadSignal}
      extraActions={court => <Button size="sm" variant="ghost" className="hover:text-brand-accent" onClick={() => setManaged(court)}>Edit details</Button>}
    />
    {managed && <ManageDialog court={managed} onClose={() => setManaged(null)} onSaved={() => { setManaged(null); setReloadSignal(value => value + 1); }} />}
  </>;
}

function ManageDialog({ court, onClose, onSaved }) {
  const [form, setForm] = useState({
    name: court.name ?? '',
    courtNumber: court.courtNumber ?? '',
    type: court.type ?? 'standard',
    description: court.description ?? '',
    hourlyRate: String(court.hourlyRate ?? ''),
    openTime: court.openTime ?? '08:00',
    closeTime: court.closeTime ?? '22:00',
    status: court.status === 'booked' ? 'available' : court.status,
    statusNote: court.statusNote ?? '',
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [dialogNode, setDialogNode] = useState(null);
  const lock = useEditLock('court', court._id, court.updatedAt);
  const update = field => value => setForm(current => ({ ...current, [field]: value }));

  const submit = async event => {
    event.preventDefault();
    const hourlyRate = Number(form.hourlyRate);
    if (!form.name.trim()) { setError('Enter a court name.'); return; }
    if (!Number.isFinite(hourlyRate) || hourlyRate < 0 || hourlyRate > 1000000) { setError('Enter a rate from 0 to 1,000,000.'); return; }
    if (form.closeTime <= form.openTime) { setError('Closing time must be after opening time.'); return; }
    if (form.status !== 'available' && !form.statusNote.trim()) { setError('Add a reason for taking the court offline.'); return; }
    setBusy(true);
    setError('');
    try {
      await courtApi.update(court._id, {
        name: form.name.trim(),
        courtNumber: form.courtNumber.trim() || court.courtNumber,
        type: form.type,
        description: form.description.trim(),
        hourlyRate,
        openTime: form.openTime,
        closeTime: form.closeTime,
        status: form.status,
        statusNote: form.status === 'available' ? '' : form.statusNote.trim(),
      }, court.updatedAt);
      onSaved();
    } catch (failure) {
      setError(failure.message);
      setBusy(false);
    }
  };

  return <div className="popup-scrim" onMouseDown={event => { if (event.target === event.currentTarget && !busy) onClose(); }}>
    <div ref={setDialogNode} role="alertdialog" aria-modal="true" aria-labelledby="court-manage-title" className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-border bg-card p-5 shadow-2xl">
      <h2 id="court-manage-title" className="font-display text-lg font-bold text-foreground">Manage {court.name}</h2>
      <p className="mt-0.5 text-xs text-muted-foreground">Details, pricing, hours, and availability.</p>
      <form onSubmit={submit} className="mt-4 space-y-4" noValidate>
        <EditLockNotice lock={lock} />
        <fieldset className="space-y-2">
          <legend className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Details</legend>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5"><Label htmlFor="court-name">Name</Label><Input id="court-name" value={form.name} onChange={event => update('name')(event.target.value)} maxLength={255} /></div>
            <div className="space-y-1.5"><Label htmlFor="court-number">Number</Label><Input id="court-number" value={form.courtNumber} onChange={event => update('courtNumber')(event.target.value)} maxLength={50} /></div>
          </div>
          <div className="space-y-1.5"><Label>Type</Label><FormSelect label="Court type" value={form.type} onValueChange={update('type')} options={typeOptions} portalContainer={dialogNode} /></div>
          <div className="space-y-1.5"><Label htmlFor="court-description">Description</Label><Input id="court-description" value={form.description} onChange={event => update('description')(event.target.value)} maxLength={2000} placeholder="Tournament-grade flooring, near entrance…" /></div>
        </fieldset>
        <fieldset className="space-y-2">
          <legend className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Pricing & hours</legend>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5"><Label htmlFor="court-rate">Rate (₱/hr)</Label><Input id="court-rate" type="number" min="0" max="1000000" step="0.01" value={form.hourlyRate} onChange={event => update('hourlyRate')(event.target.value)} /></div>
            <div className="space-y-1.5"><Label>Opens</Label><FormSelect label="Opens" value={form.openTime} onValueChange={update('openTime')} options={clockOptions} portalContainer={dialogNode} /></div>
            <div className="space-y-1.5"><Label>Closes</Label><FormSelect label="Closes" value={form.closeTime} onValueChange={update('closeTime')} options={clockOptions} portalContainer={dialogNode} /></div>
          </div>
        </fieldset>
        <fieldset className="space-y-2">
          <legend className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Availability</legend>
          <div className="space-y-1.5"><Label>Status</Label><FormSelect label="Court status" value={form.status} onValueChange={update('status')} options={statusOptions} portalContainer={dialogNode} /></div>
          {form.status !== 'available' && <div className="space-y-1.5"><Label htmlFor="court-status-note">Reason</Label><Input id="court-status-note" value={form.statusNote} onChange={event => update('statusNote')(event.target.value)} maxLength={1000} placeholder="Net replacement until Friday" /></div>}
        </fieldset>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button type="submit" className=" bg-brand-accent text-white hover:bg-[#094d12]" disabled={busy || !lock.canEdit}>{busy ? 'Saving…' : 'Save changes'}</Button>
        </div>
      </form>
    </div>
  </div>;
}
