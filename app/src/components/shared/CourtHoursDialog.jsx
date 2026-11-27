import { useState } from 'react';
import { Dialog } from '@base-ui/react/dialog';
import { Button } from '../ui/Button';
import { Label } from '../ui/label';
import { FormSelect } from '../ui/FormSelect';
import { courtApi } from '../../lib/api';
import { clock12 } from '../../lib/calendar-date';
import { clockMinutes } from '../../lib/court-status';
import { useEditLock } from '../../hooks/use-edit-lock';
import { useConfirm } from '../../hooks/use-confirm';
import EditLockNotice from './EditLockNotice';

const pad = value => String(value).padStart(2, '0');
const clockOptions = Array.from({ length: 36 }, (_, index) => {
  const minutes = 6 * 60 + index * 30;
  const value = `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
  return { value, label: clock12(value) };
});

/** Set when a single court opens and closes; bookings outside these hours are refused. */
export default function CourtHoursDialog({ court, onClose, onSaved }) {
  const [openTime, setOpenTime] = useState(court.openTime ?? '08:00');
  const [closeTime, setCloseTime] = useState(court.closeTime ?? '22:00');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [requestConfirm, confirmDialog] = useConfirm();
  const lock = useEditLock('court', court._id, court.updatedAt);
  const locked = !lock.canEdit;

  const remove = async () => {
    setBusy(true);
    setError('');
    try {
      await courtApi.remove(court._id);
      onSaved();
    } catch (failure) {
      setError(failure.message);
      setBusy(false);
      setConfirmRemove(false);
    }
  };

  const submit = async event => {
    event.preventDefault();
    if (locked) return;
    if (clockMinutes(closeTime) <= clockMinutes(openTime)) { setError('Closing time must be after opening time.'); return; }
    if (!await requestConfirm({ title: 'Save court hours?', message: `New bookings for ${court.name} must fit between ${openTime} and ${closeTime}.`, confirmLabel: 'Save hours' })) return;
    setBusy(true);
    setError('');
    try {
      await courtApi.setHours(court._id, { openTime, closeTime }, court.updatedAt);
      onSaved();
    } catch (failure) {
      setError(failure.message);
      setBusy(false);
    }
  };

  return <Dialog.Root open onOpenChange={open => { if (!open && !busy) onClose(); }}>
    {confirmDialog}
    <Dialog.Portal>
      <Dialog.Backdrop className="fixed inset-0 z-50 bg-background/60" />
      <Dialog.Popup className="fixed left-1/2 top-1/2 z-50 max-h-[90vh] w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl border border-border bg-card p-6 shadow-2xl">
        <Dialog.Title className="font-display text-xl font-bold text-foreground">{court.name} hours</Dialog.Title>
        <Dialog.Description className="mt-1 text-sm text-muted-foreground">Bookings on this court must fall inside these hours.</Dialog.Description>
        <form onSubmit={submit} className="mt-5 space-y-4">
          <EditLockNotice lock={lock} />
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Opens</Label>
              <FormSelect label="Opens" value={openTime} onValueChange={setOpenTime} options={clockOptions} />
            </div>
            <div className="space-y-1.5">
              <Label>Closes</Label>
              <FormSelect label="Closes" value={closeTime} onValueChange={setCloseTime} options={clockOptions} />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="outline" onClick={onClose} disabled={busy}>Close</Button>
            <Button type="submit" className=" bg-brand-accent text-white hover:bg-[#094d12]" disabled={busy || locked}>
              {busy ? 'Saving…' : 'Save hours'}
            </Button>
          </div>
        </form>

        <div className="mt-6 space-y-3 border-t border-border pt-5">
          {confirmRemove ? <>
            <p className="text-sm text-muted-foreground">Remove {court.name}? This cannot be undone. Courts with bookings or history cannot be removed; set them offline instead.</p>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setConfirmRemove(false)} disabled={busy}>Keep court</Button>
              <Button type="button" variant="destructive" onClick={remove} disabled={busy || locked}>{busy ? 'Removing…' : 'Remove court'}</Button>
            </div>
          </> : <Button type="button" variant="destructive" onClick={() => setConfirmRemove(true)} disabled={busy || locked}>Remove court</Button>}
        </div>
        {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
      </Dialog.Popup>
    </Dialog.Portal>
  </Dialog.Root>;
}
