import { useState } from 'react';
import { Dialog } from '@base-ui/react/dialog';
import { CalendarX2 } from 'lucide-react';
import { Button } from '../ui/Button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { FormSelect } from '../ui/FormSelect';
import StatusPill from './StatusPill';
import { apiRequest, bookingApi } from '../../lib/api';
import { BOOKING_SWATCHES } from '../../lib/booking-colors';
import { clockMinutes, isBookableCourt } from '../../lib/court-status';
import { useEditLock } from '../../hooks/use-edit-lock';
import { useApiQuery } from '../../hooks/use-api-query';
import { useConfirm } from '../../hooks/use-confirm';
import { clock12, dateKey } from '../../lib/calendar-date';
import { findBookingConflict } from '../../lib/booking-conflict';
import EditLockNotice from './EditLockNotice';

const pad = value => String(value).padStart(2, '0');
const timeOf = value => `${pad(value.getHours())}:${pad(value.getMinutes())}`;
const times = Array.from({ length: 36 }, (_, index) => timeOf(new Date(2000, 0, 1, 6, index * 30)));
// h:mm label, e.g. 90 -> "1:30".
const durationLabel = minutes => `${Math.floor(minutes / 60)}:${pad(minutes % 60)}`;
// 1:00 to 6:00 in 30-minute steps.
const DURATION_MINUTES = Array.from({ length: 11 }, (_, index) => 60 + index * 30);
const statusActions = {
  pending: ['confirm', 'Confirm booking', 'Confirm the reservation for this player.'],
  confirmed: ['check-in', 'Check in', 'Record that the player has arrived.'],
  checked_in: ['check-out', 'Check out', 'Complete this booking and record the player’s checkout.'],
  completed: ['reopen', 'Reopen booking', 'Return this booking to checked-in status.'],
};
const statusTones = { pending: 'warning', confirmed: 'info', checked_in: 'success', completed: 'neutral', no_show: 'danger', cancelled: 'neutral' };

/** Create a walk-in or edit a booking's court and time, or cancel it with a reason. */
export default function BookingDialog({ day, courts, booking, initial, onClose, onSaved }) {
  const editing = Boolean(booking);
  const onlineBooked = editing && booking.source === 'online';
  const paymentStatus = booking?.paymentStatus ?? 'unpaid';
  const bookingId = booking?._id;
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
  const [requestConfirm, confirmDialog] = useConfirm();
  const [color, setColor] = useState(booking?.color ?? '');
  // New walk-ins have no record yet, so only edits take a lock.
  const lock = useEditLock(editing ? 'booking' : null, booking?._id, booking?.updatedAt);
  const update = field => value => setForm(current => ({ ...current, [field]: value }));
  const selectedCourt = courts.find(court => String(court._id) === String(form.courtId));
  // Keep an existing booking's length selectable even if it falls outside 1:00-6:00.
  const durations = [...new Set([...DURATION_MINUTES, booking?.durationMinutes].filter(Boolean))]
    .sort((a, b) => a - b).map(minutes => ({ value: String(minutes), label: durationLabel(minutes) }));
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

  const endTime = timeOf(new Date(new Date(2000, 0, 1, ...form.startTime.split(':').map(Number)).getTime() + Number(form.duration) * 60000));
  // Display only; the server prices the booking.
  const estimate = selectedCourt?.hourlyRate != null ? Math.round(Number(selectedCourt.hourlyRate) * Number(form.duration) / 60) : null;

  // Fresh copy of the day's bookings so a slot taken since the page loaded is caught too.
  // The server still rejects overlaps (409); this only warns before submit.
  const dayBookings = useApiQuery(`/bookings?date=${dateKey(day)}&limit=100`);
  const conflict = form.courtId ? findBookingConflict(dayBookings.data, { courtId: form.courtId, ...schedule(), ignoreId: booking?._id }) : null;
  const conflictText = conflict && `${selectedCourt?.name ?? 'This court'} is already booked ${clock12(timeOf(new Date(conflict.startAt)))}–${clock12(timeOf(new Date(conflict.endAt)))}${conflict.guestName || conflict.playerName ? ` by ${conflict.guestName || conflict.playerName}` : ''}. Choose another time or court.`;

  const run = async action => {
    setBusy(true);
    setError('');
    try {
      await action();
      onSaved();
    } catch (failure) {
      setError(failure.message);
      setBusy(false);
      // Someone else took the slot in the meantime: reload so the slot-taken notice shows who.
      if (failure.code === 'CONFLICT') dayBookings.reload();
    }
  };

  const submit = async event => {
    event.preventDefault();
    if (conflict || busy || !lock.canEdit || onlineBooked || !selectedCourt) return;
    if (!editing) {
      if (form.kind === 'member' && !form.playerEmail.trim()) { setError('Enter the member email.'); return; }
      if (form.kind === 'guest' && !form.guestName.trim()) { setError('Enter the guest name.'); return; }
    }
    const time = `${clock12(form.startTime)}–${clock12(endTime)}`;
    if (!await requestConfirm({
      title: editing ? 'Save the new booking time?' : 'Create this walk-in booking?',
      message: `Reserve ${selectedCourt.name} for ${time}.`,
      confirmLabel: editing ? 'Save booking' : 'Create booking',
    })) return;
    if (editing) return run(() => bookingApi.reschedule(bookingId, { courtId: form.courtId, ...schedule() }, booking?.updatedAt));
    return run(() => bookingApi.walkIn({
      courtId: form.courtId, ...schedule(), notes: form.notes.trim() || undefined,
      ...(form.kind === 'member' ? { playerEmail: form.playerEmail.trim() } : { guestName: form.guestName.trim() }),
    }));
  };

  const cancel = async () => {
    if (busy || !lock.canEdit) return;
    if (!form.reason.trim()) { setError('Enter a cancellation reason.'); return; }
    if (!await requestConfirm({ title: 'Cancel this booking?', message: 'Release the court slot and record the cancellation reason.', confirmLabel: 'Cancel booking', cancelLabel: 'Keep booking', tone: 'danger' })) return;
    run(() => bookingApi.cancel(bookingId, form.reason.trim()));
  };

  return <Dialog.Root open onOpenChange={open => { if (!open && !busy) onClose(); }}>
    {confirmDialog}
    <Dialog.Portal>
      <Dialog.Backdrop className="fixed inset-0 z-50 bg-background/60" />
      <Dialog.Popup className="fixed left-1/2 top-1/2 z-50 max-h-[90vh] w-[calc(100%-2rem)] max-w-2xl -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl border border-border bg-card shadow-2xl">
        <div className="border-b border-border px-6 pb-4 pt-5">
          <Dialog.Title className="font-display text-xl font-medium tracking-tight text-foreground">{editing ? 'Manage booking' : 'New walk-in booking'}</Dialog.Title>
          <Dialog.Description className="mt-1 text-sm text-muted-foreground">
            {editing ? `${booking.playerName} · ${booking.courtName}` : day.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}
          </Dialog.Description>
        </div>

        <form onSubmit={submit} noValidate>
          <div className="space-y-5 px-6 py-5">
            <EditLockNotice lock={lock} />
            <div className="grid gap-6 md:grid-cols-2">
              {editing ? <fieldset className="min-w-0">
                <legend className="mb-3 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Booking</legend>
                <div className="divide-y divide-border rounded-lg border border-border">
                  <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-3">
                    <span className="flex items-center gap-2 text-sm font-medium text-foreground">Status <StatusPill tone={statusTones[booking.status] ?? 'neutral'}>{String(booking.status).replaceAll('_', ' ')}</StatusPill></span>
                    {statusActions[booking.status] && <Button type="button" variant="outline" size="sm" disabled={busy || !lock.canEdit} onClick={async () => {
                      const [action, label, message] = statusActions[booking.status];
                      if (!await requestConfirm({ title: `${label}?`, message, confirmLabel: label })) return;
                      run(() => apiRequest(`/bookings/${bookingId}/${action}`, { method: 'PATCH', body: {} }));
                    }}>{statusActions[booking.status][1]}</Button>}
                  </div>
                  <div className="space-y-2 px-3 py-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="flex items-center gap-2 text-sm font-medium text-foreground">Payment <StatusPill tone={paymentStatus === 'paid' ? 'success' : paymentStatus === 'pending' ? 'warning' : 'danger'}>{paymentStatus.replaceAll('_', ' ')}</StatusPill></span>
                      <span className="font-display text-sm font-medium tabular-nums text-foreground">₱{Number(booking.amount ?? 0).toLocaleString()}</span>
                    </div>
                    {['unpaid', 'pending'].includes(paymentStatus) && booking.amount != null && <div className="flex flex-wrap justify-end gap-2">
                      {!paymentConfirming ? <Button type="button" variant="outline" size="sm" disabled={busy || !lock.canEdit} onClick={() => setPaymentConfirming(true)}>{paymentStatus === 'pending' ? 'Confirm payment' : 'Record cash'}</Button> : <>
                        <Button type="button" variant="ghost" size="sm" onClick={() => setPaymentConfirming(false)} disabled={busy}>Cancel</Button>
                        <Button type="button" size="sm" onClick={() => run(() => bookingApi.confirmPayment(booking._id))} disabled={busy || !lock.canEdit}>{busy ? 'Saving…' : paymentStatus === 'pending' ? 'Confirm as paid' : 'Confirm cash received'}</Button>
                      </>}
                    </div>}
                  </div>
                  <div className="space-y-2.5 px-3 py-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium text-foreground">Color tag</span>
                      <Button type="button" variant="outline" size="sm" disabled={busy || !lock.canEdit || color === (booking.color ?? '')} onClick={async () => {
                        if (await requestConfirm({ title: 'Save the booking color?', message: 'Update the color tag shown on the booking calendar.', confirmLabel: 'Save color' })) {
                          run(() => bookingApi.setColor(bookingId, color));
                        }
                      }}>Save color</Button>
                    </div>
                    <div className="flex flex-wrap gap-2.5" role="group" aria-label="Booking color">
                      {BOOKING_SWATCHES.map(swatch => <button key={swatch.value} type="button" aria-label={`Set booking color ${swatch.value}`} aria-pressed={color === swatch.value} title={swatch.value} disabled={busy || !lock.canEdit} onClick={() => setColor(swatch.value)} className={`size-7 rounded-full ${swatch.dot} outline-2 outline-offset-2 transition-transform hover:scale-110 ${color === swatch.value ? 'outline-brand-accent' : 'outline-transparent'}`} />)}
                    </div>
                  </div>
                </div>
              </fieldset> : <fieldset className="min-w-0 space-y-4">
                <legend className="mb-3 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Player</legend>
                <div className="grid grid-cols-2 gap-1 rounded-lg border border-border bg-muted p-1" role="group" aria-label="Booking type">
                  {[['guest', 'Guest'], ['member', 'Member']].map(([value, label]) => (
                    <button key={value} type="button" aria-pressed={form.kind === value} onClick={() => update('kind')(value)}
                      className={`h-8 rounded-[4px] text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${form.kind === value ? 'bg-brand-accent text-white' : 'text-muted-foreground hover:text-foreground'}`}>{label}</button>
                  ))}
                </div>
                {form.kind === 'member' ? <div className="space-y-1.5">
                  <Label htmlFor="walk-in-email">Member email</Label>
                  <Input id="walk-in-email" type="email" autoFocus value={form.playerEmail} onChange={event => update('playerEmail')(event.target.value)} maxLength={320} placeholder="member@example.com" />
                </div> : <div className="space-y-1.5">
                  <Label htmlFor="walk-in-guest">Guest name</Label>
                  <Input id="walk-in-guest" autoFocus value={form.guestName} onChange={event => update('guestName')(event.target.value)} maxLength={100} placeholder="Full name" />
                </div>}
                <div className="space-y-1.5">
                  <Label htmlFor="walk-in-notes">Notes <span className="font-normal text-muted-foreground">(optional)</span></Label>
                  <Input id="walk-in-notes" value={form.notes} onChange={event => update('notes')(event.target.value)} maxLength={500} placeholder="Racket rental, group size…" />
                </div>
              </fieldset>}

              <fieldset className="min-w-0 space-y-4">
                <legend className="mb-3 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Court and time</legend>
                {onlineBooked && <p className="rounded-lg border border-border bg-muted px-3 py-2.5 text-sm text-muted-foreground">Booked online by the player. Staff cannot move it. The player cancels and rebooks instead.</p>}
                <div className="space-y-1.5">
                  <Label>Court</Label>
                  <FormSelect label="Court" value={form.courtId} onValueChange={update('courtId')} disabled={onlineBooked}
                    options={courts.filter(court => isBookableCourt(court) || String(court._id) === String(booking?.courtId))
                      .map(court => ({ value: court._id, label: isBookableCourt(court) ? court.name : `${court.name} (offline)` }))} />
                  {selectedCourt && <p className="text-xs text-muted-foreground">Open {clock12(selectedCourt.openTime ?? '08:00')}–{clock12(selectedCourt.closeTime ?? '22:00')} · ₱{Number(selectedCourt.hourlyRate).toLocaleString()}/hr</p>}
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label>Start time</Label>
                    <FormSelect label="Start time" value={form.startTime} onValueChange={update('startTime')} options={startTimes.map(time => ({ value: time, label: clock12(time) }))} disabled={onlineBooked} />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Duration</Label>
                    <FormSelect label="Duration" value={form.duration} onValueChange={update('duration')} options={durations} disabled={onlineBooked} />
                  </div>
                </div>
              </fieldset>
            </div>

            {conflictText && <p role="alert" className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2.5 text-sm text-destructive">
              <CalendarX2 size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
              <span><span className="font-semibold">Slot taken.</span> {conflictText}</span>
            </p>}
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            {editing && <div className="space-y-1.5 border-t border-border pt-5">
              <Label htmlFor="cancel-reason">Cancel booking</Label>
              <div className="flex flex-col gap-2 sm:flex-row">
                {/* Enter here must not submit the reschedule form. */}
                <Input id="cancel-reason" placeholder="Reason for cancelling" value={form.reason} onChange={event => update('reason')(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); cancel(); } }} maxLength={2000} className="flex-1" />
                <Button type="button" variant="destructive" onClick={cancel} disabled={busy || !lock.canEdit}>{busy ? 'Cancelling…' : 'Cancel booking'}</Button>
              </div>
            </div>}
          </div>

          <div className="flex flex-col gap-3 border-t border-border bg-muted/40 px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-muted-foreground" aria-live="polite">
              {selectedCourt ? <><span className="font-medium text-foreground">{selectedCourt.name}</span> · <span className="tabular-nums">{clock12(form.startTime)}–{clock12(endTime)}</span>{estimate != null && <> · <span className="font-medium tabular-nums text-foreground">₱{estimate.toLocaleString()}</span> est.</>}</> : 'Choose a court'}
            </p>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={onClose} disabled={busy}>Close</Button>
              <Button type="submit" disabled={busy || !lock.canEdit || Boolean(conflict) || onlineBooked}>
                {busy ? 'Saving…' : editing ? 'Save changes' : 'Create booking'}
              </Button>
            </div>
          </div>
        </form>
      </Dialog.Popup>
    </Dialog.Portal>
  </Dialog.Root>;
}
