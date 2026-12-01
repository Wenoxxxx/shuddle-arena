import { useState } from 'react';
import { Button } from '../ui/Button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { FormSelect } from '../ui/FormSelect';
import { courtApi } from '../../lib/api';
import { useEditLock } from '../../hooks/use-edit-lock';
import { useConfirm } from '../../hooks/use-confirm';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../ui/dialog';
import EditLockNotice from './EditLockNotice';

const statusOptions = ['available', 'maintenance', 'inactive'].map(value => ({ value, label: value }));
const typeOptions = ['standard', 'tournament', 'vip'].map(value => ({ value, label: value }));
const clockOptions = Array.from({ length: 36 }, (_, index) => {
  const minutes = 6 * 60 + index * 30;
  const value = `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
  return { value, label: value };
});
/** Edit one court's details, price, hours and availability, or remove a court with no history. */
export default function CourtDetailsDialog({ court, onClose, onSaved }) {
  // A booked court edits as available; its status is sent only when it was changed here.
  const initialStatus = court.status === 'booked' ? 'available' : court.status;
  const [form, setForm] = useState({
    name: court.name ?? '',
    courtNumber: court.courtNumber ?? '',
    type: court.type ?? 'standard',
    description: court.description ?? '',
    hourlyRate: String(court.hourlyRate ?? ''),
    openTime: court.openTime ?? '08:00',
    closeTime: court.closeTime ?? '22:00',
    status: initialStatus,
    statusNote: court.statusNote ?? '',
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [dialogNode, setDialogNode] = useState(null);
  const [requestConfirm, confirmDialog] = useConfirm();
  const lock = useEditLock('court', court._id, court.updatedAt);
  const update = field => value => setForm(current => ({ ...current, [field]: value }));

  const submit = async event => {
    event.preventDefault();
    if (!lock.canEdit || busy) return;
    const hourlyRate = Number(form.hourlyRate);
    if (!form.name.trim()) { setError('Enter a court name.'); return; }
    if (!Number.isFinite(hourlyRate) || hourlyRate < 0 || hourlyRate > 1000000) { setError('Enter a rate from 0 to 1,000,000.'); return; }
    if (form.closeTime <= form.openTime) { setError('Closing time must be after opening time.'); return; }
    if (form.status !== 'available' && !form.statusNote.trim()) { setError('Add a reason for taking the court offline.'); return; }
    if (!await requestConfirm({ title: `Save changes to ${court.name}?`, message: 'Apply the updated court details, hours, pricing and availability.', confirmLabel: 'Save court' })) return;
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
        ...(form.status !== initialStatus && { status: form.status }),
        ...(form.status !== 'available' && { statusNote: form.statusNote.trim() }),
      }, court.updatedAt);
      onSaved();
    } catch (failure) {
      setError(failure.message);
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!lock.canEdit || busy) return;
    if (!await requestConfirm({ title: `Remove ${court.name}?`, message: 'This cannot be undone. Courts with bookings or history cannot be removed; set them inactive instead.', confirmLabel: 'Remove court', tone: 'danger' })) return;
    setBusy(true);
    setError('');
    try {
      await courtApi.remove(court._id);
      onSaved('Court removed.');
    } catch (failure) {
      setError(failure.message);
      setBusy(false);
    }
  };

  return <Dialog open onOpenChange={open => { if (!open && !busy) onClose(); }}>
    {confirmDialog}
    <DialogContent ref={setDialogNode}>
      <DialogHeader>
        <DialogTitle>Manage {court.name}</DialogTitle>
        <DialogDescription>Details, pricing, hours, and availability.</DialogDescription>
      </DialogHeader>
      <form onSubmit={submit} className="space-y-4 p-5">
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
          <Button type="button" variant="destructive" className="mr-auto" onClick={remove} disabled={busy || !lock.canEdit}>Remove court</Button>
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button type="submit" className=" bg-brand-accent text-white hover:bg-[#094d12]" disabled={busy || !lock.canEdit}>{busy ? 'Saving…' : 'Save changes'}</Button>
        </div>
      </form>
    </DialogContent>
  </Dialog>;
}
