import { useState } from 'react';
import { Dialog } from '@base-ui/react/dialog';
import { Button } from '../ui/Button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { FormSelect } from '../ui/FormSelect';
import StatusPill from './StatusPill';
import { apiRequest, bookingApi } from '../../lib/api';
import { BOOKING_SWATCHES } from '../../lib/booking-colors';
import { clockMinutes, isBookableCourt } from '../../lib/court-status';
import { useEditLock } from '../../hooks/use-edit-lock';
import EditLockNotice from './EditLockNotice';

const pad = value => String(value).padStart(2, '0');
const timeOf = value => `${pad(value.getHours())}:${pad(value.getMinutes())}`;
const times = Array.from({ length: 36 }, (_, index) => timeOf(new Date(2000, 0, 1, 6, index * 30)));
const durations = Array.from({ length: 16 }, (_, index) => (index + 1) * 30)
  .map(minutes => ({ value: String(minutes), label: minutes % 60 ? `${minutes} min` : `${minutes / 60} hr` }));
const statusActions = {
  pending: ['confirm', 'Confirm booking'],
  confirmed: ['check-in', 'Check in'],
  checked_in: ['check-out', 'Check out'],
  completed: ['reopen', 'Reopen booking'],
};
const statusTones = { pending: 'warning', confirmed: 'info', checked_in: 'success', completed: 'neutral', no_show: 'danger', cancelled: 'neutral' };

/** Create a walk-in or edit a booking's court and time, or cancel it with a reason. */
export default function BookingDialog({ day, courts, booking, initial, onClose, onSaved }) {
  const editing = Boolean(booking);
  const paymentStatus = booking?.paymentStatus ?? 'unpaid';
  const [form, setForm] = useState(() => ({
    courtId: booking?.courtId ?? initial?.courtId ?? courts.find(isBookableCourt)?._id ?? '',
    startTime: booking ? timeOf(new Date(booking.startAt)) : `${pad(initial?.hour ?? 8)}:00`,
    duration: String(booking?.durationMinutes ?? 60),
    kind: 'guest',
    guestName: '',
    playerEmail: '',
    notes: '',
    reason: '',
  }));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [paymentConfirming, setPaymentConfirming] = useState(false);
  const [color, setColor] = useState(booking?.color ?? '');
  // New walk-ins have no record yet, so only edits take a lock.
  const lock = useEditLock(editing ? 'booking' : null, booking?._id);
  const update = field => value => setForm(current => ({ ...current, [field]: value }));
  const selectedCourt = courts.find(court => String(court._id) === String(form.courtId));
  const startTimes = times.filter(time => time === form.startTime || !selectedCourt || (
    clockMinutes(time) >= clockMinutes(selectedCourt.openTime ?? '08:00')
    && clockMinutes(time) + Number(form.duration) <= clockMinutes(selectedCourt.closeTime ?? '22:00')
  ));

  const schedule = () => {
    const [hour, minute] = form.startTime.split(':').map(Number);
    const startAt = new Date(day);
    startAt.setHours(hour, minute, 0, 0);
    return { startAt: startAt.toISOString(), endAt: new Date(startAt.getTime() + Number(form.duration) * 60000).toISOString() };
  };

  const run = async action => {
    setBusy(true);
    setError('');
    try {
      await action();
      onSaved();
    } catch (failure) {
      setError(failure.message);
      setBusy(false);
    }
  };

  const submit = event => {
    event.preventDefault();
    if (editing) return run(() => bookingApi.reschedule(booking._id, { courtId: form.courtId, ...schedule() }));
    if (form.kind === 'member') {
      if (!form.playerEmail.trim()) { setError('Enter the member email.'); return undefined; }
      return run(() => bookingApi.walkIn({
        courtId: form.courtId, ...schedule(), playerEmail: form.playerEmail.trim(), notes: form.notes.trim() || undefined,
      }));
    }
    if (!form.guestName.trim()) { setError('Enter the guest name.'); return undefined; }
    return run(() => bookingApi.walkIn({
      courtId: form.courtId, ...schedule(), guestName: form.guestName.trim(), notes: form.notes.trim() || undefined,
    }));
  };

  const cancel = () => {
    if (!form.reason.trim()) { setError('Enter a cancellation reason.'); return; }
    run(() => bookingApi.cancel(booking._id, form.reason.trim()));
  };

  return <Dialog.Root open onOpenChange={open => { if (!open && !busy) onClose(); }}>
    <Dialog.Portal>
      <Dialog.Backdrop className="fixed inset-0 z-50 bg-background/60" />
      <Dialog.Popup className="fixed left-1/2 top-1/2 z-50 max-h-[90vh] w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl border border-border bg-card p-5 shadow-2xl">
        <Dialog.Title className="font-display text-lg font-bold text-foreground">{editing ? 'Manage booking' : 'New walk-in booking'}</Dialog.Title>
        <Dialog.Description className="mt-0.5 text-xs text-muted-foreground">
          {editing ? `${booking.playerName} · ${booking.courtName}` : day.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}
        </Dialog.Description>
        {selectedCourt && <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-brand-accent/10 px-2.5 py-1 text-xs font-semibold text-brand-accent">{selectedCourt.name} · ₱{Number(selectedCourt.hourlyRate).toLocaleString()}/hr · {selectedCourt.openTime ?? '08:00'}–{selectedCourt.closeTime ?? '22:00'}</p>}

        <form onSubmit={submit} className="mt-4 space-y-4">
          <EditLockNotice lock={lock} />
          <fieldset className="space-y-2">
            <legend className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Schedule</legend>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Start time</Label>
              <FormSelect label="Start time" value={form.startTime} onValueChange={update('startTime')} options={startTimes.map(time => ({ value: time, label: time }))} />
            </div>
            <div className="space-y-1.5">
              <Label>Duration</Label>
              <FormSelect label="Duration" value={form.duration} onValueChange={update('duration')} options={durations} />
            </div>
          </div>
          </fieldset>

          <fieldset className="space-y-2">
            <legend className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Court</legend>
          <div className="space-y-1.5">
            <Label className="sr-only">Court</Label>
              <FormSelect label="Court" value={form.courtId} onValueChange={update('courtId')}
                options={courts.filter(court => isBookableCourt(court) || String(court._id) === String(booking?.courtId))
                  .map(court => ({ value: court._id, label: isBookableCourt(court) ? court.name : `${court.name} (offline)` }))} />
          </div>
          </fieldset>

          {!editing && <fieldset className="space-y-2">
            <legend className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Player</legend>
            <div className="flex gap-2" role="group" aria-label="Booking type">
              {[['guest', 'Guest'], ['member', 'Member']].map(([value, label]) => (
                <Button key={value} type="button" variant={form.kind === value ? 'default' : 'outline'} size="sm" className="flex-1 rounded-full" onClick={() => update('kind')(value)}>{label}</Button>
              ))}
            </div>
            {form.kind === 'member' ? <div className="space-y-1.5">
              <Label htmlFor="walk-in-email">Member email</Label>
              <Input id="walk-in-email" type="email" autoFocus value={form.playerEmail} onChange={event => update('playerEmail')(event.target.value)} maxLength={320} placeholder="member@example.com" />
            </div> : <div className="space-y-1.5">
              <Label htmlFor="walk-in-guest">Guest name</Label>
              <Input id="walk-in-guest" autoFocus value={form.guestName} onChange={event => update('guestName')(event.target.value)} maxLength={100} />
            </div>}
            <div className="space-y-1.5">
              <Label htmlFor="walk-in-notes">Notes</Label>
              <Input id="walk-in-notes" value={form.notes} onChange={event => update('notes')(event.target.value)} maxLength={500} placeholder="Optional" />
            </div>
          </fieldset>}

          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="outline" className="rounded-full" onClick={onClose} disabled={busy}>Close</Button>
            <Button type="submit" className="rounded-full bg-brand-accent text-white hover:bg-[#094d12]" disabled={busy || !lock.canEdit}>
              {busy ? 'Saving…' : editing ? 'Save changes' : 'Create booking'}
            </Button>
          </div>
        </form>

        {editing && <div className="mt-5 space-y-3 border-t border-border pt-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2"><span className="text-sm font-semibold text-foreground">Booking status</span><StatusPill tone={statusTones[booking.status] ?? 'neutral'}>{String(booking.status).replaceAll('_', ' ')}</StatusPill></div>
            {statusActions[booking.status] && <Button type="button" variant="outline" size="sm" disabled={busy || !lock.canEdit} onClick={() => {
              const [action] = statusActions[booking.status];
              run(() => apiRequest(`/bookings/${booking._id}/${action}`, { method: 'PATCH', body: {} }));
            }}>{statusActions[booking.status][1]}</Button>}
          </div>
        </div>}

        {editing && <div className="mt-5 space-y-3 border-t border-border pt-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-foreground">Player color</p>
              <p className="text-xs text-muted-foreground">Choose a color tag for the check-in queue.</p>
            </div>
            <Button type="button" variant="outline" size="sm" disabled={busy || !lock.canEdit || color === (booking.color ?? '')} onClick={() => run(() => bookingApi.setColor(booking._id, color))}>Save color</Button>
          </div>
          <div className="flex flex-wrap gap-3" role="group" aria-label="Booking color">
            {BOOKING_SWATCHES.map(swatch => <button key={swatch.value} type="button" aria-label={`Set booking color ${swatch.value}`} aria-pressed={color === swatch.value} title={swatch.value} disabled={busy || !lock.canEdit} onClick={() => setColor(swatch.value)} className={`size-8 rounded-full ${swatch.dot} outline-2 outline-offset-2 transition-transform hover:scale-110 ${color === swatch.value ? 'outline-brand-accent' : 'outline-transparent'}`} />)}
          </div>
        </div>}

        {editing && <div className="mt-5 space-y-3 border-t border-border pt-4">
          <div className="space-y-1.5">
            <Label htmlFor="cancel-reason">Cancel booking</Label>
            <Input id="cancel-reason" placeholder="Reason" value={form.reason} onChange={event => update('reason')(event.target.value)} maxLength={2000} />
          </div>
          <div className="flex justify-end">
            <Button type="button" variant="destructive" className="rounded-full" onClick={cancel} disabled={busy || !lock.canEdit}>{busy ? 'Cancelling…' : 'Cancel booking'}</Button>
          </div>
        </div>}

        {editing && <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
          <div>
            <p className="text-sm font-semibold text-foreground">Payment · {paymentStatus.replaceAll('_', ' ')}</p>
            <p className="text-xs text-muted-foreground">Amount: ₱{Number(booking.amount ?? 0).toLocaleString()}</p>
          </div>
          {['unpaid', 'pending'].includes(paymentStatus) && booking.amount != null && <div className="flex flex-wrap gap-2">
            {!paymentConfirming ? <Button type="button" variant="outline" className="rounded-full border-brand-accent/30 text-brand-accent hover:bg-brand-accent/5" disabled={busy || !lock.canEdit} onClick={() => setPaymentConfirming(true)}>{paymentStatus === 'pending' ? 'Confirm payment' : 'Record cash'}</Button> : <>
              <Button type="button" variant="outline" size="sm" onClick={() => setPaymentConfirming(false)} disabled={busy}>Cancel</Button>
              <Button type="button" className="bg-brand-accent text-white hover:bg-[#094d12]" onClick={() => run(() => bookingApi.confirmPayment(booking._id))} disabled={busy || !lock.canEdit}>{busy ? 'Saving…' : paymentStatus === 'pending' ? 'Confirm as paid' : 'Confirm cash received'}</Button>
            </>}
          </div>}
        </div>}
      </Dialog.Popup>
    </Dialog.Portal>
  </Dialog.Root>;
}
