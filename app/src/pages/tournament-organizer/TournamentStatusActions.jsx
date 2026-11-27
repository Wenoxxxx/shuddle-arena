import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/input';
import DateTimePicker from '../../components/shared/DateTimePicker';
import { tournamentApi, withdrawalApi } from '../../lib/api';
import { manilaDateTimeInput, manilaDateTimeToIso } from '../../lib/manila-time';
import { useConfirm } from '../../hooks/use-confirm';
import { useUrlStep } from '../../hooks/use-url-step';

const money = value => `₱${Number(value ?? 0).toLocaleString('en-PH')}`;
// Statuses each panel can open in, matching canPostpone and canCancel below. Other actions are gated by their buttons.
const ACTION_STATUSES = {
  postpone: ['open', 'closed', 'ongoing'],
  cancel: ['draft', 'open', 'closed', 'ongoing', 'postponed'],
};

/**
 * Postpone (new dates; entries stay), cancel (paid entries go to the refund queue),
 * and resume a postponed tournament. All times are Asia/Manila.
 */
export default function TournamentStatusActions({ tournament, onMutate }) {
  const [requestConfirm, confirmDialog] = useConfirm();
  // The open panel is in the URL (?action=), so Back closes it and a refresh keeps it open.
  // A panel the current status doesn't allow (stale link, or the status just changed) stays closed.
  const [action, openAction, closeAction] = useUrlStep('action');
  const mode = (ACTION_STATUSES[action] && !ACTION_STATUSES[action].includes(tournament.status)) ? null : action || null;
  const setMode = next => (next ? openAction(next) : closeAction());
  const [startsAt, setStartsAt] = useState(manilaDateTimeInput(tournament.startsAt) ?? '');
  const [endsAt, setEndsAt] = useState(manilaDateTimeInput(tournament.endsAt) ?? '');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const canPostpone = ['open', 'closed', 'ongoing'].includes(tournament.status);
  const canCancel = ['draft', 'open', 'closed', 'ongoing', 'postponed'].includes(tournament.status);
  const canResume = tournament.status === 'postponed';
  if (!canPostpone && !canCancel && !canResume) return null;

  async function postpone(event) {
    event.preventDefault();
    if (!startsAt || !endsAt) { toast.error('Set the new start and end'); return; }
    if (!await requestConfirm({ title: 'Postpone the tournament?', message: 'The published schedule is withdrawn, court blocks are released and all players are notified. Entries stay.', confirmLabel: 'Postpone' })) return;
    setBusy(true);
    try {
      await withdrawalApi.postpone(tournament._id, {
        startsAt: manilaDateTimeToIso(startsAt), endsAt: manilaDateTimeToIso(endsAt), ...(reason.trim() ? { reason: reason.trim() } : {}),
      });
      toast.success('Tournament postponed. Players were notified.');
      setMode(null);
      onMutate();
    } catch (error) { toast.error(error.message); } finally { setBusy(false); }
  }

  async function cancel(event) {
    event.preventDefault();
    if (!reason.trim()) { toast.error('Enter the cancellation reason sent to players'); return; }
    setBusy(true);
    try {
      try {
        await withdrawalApi.cancelTournament(tournament._id, { reason: reason.trim() });
      } catch (error) {
        if (error.code !== 'CONFIRMATION_REQUIRED') throw error;
        const details = error.details ?? {};
        if (!await requestConfirm({ title: 'Cancel the tournament?', message: `${error.message}\n\nPaid entries: ${details.paidEntries ?? 0}\nTo refund (before policy): ${money(details.toRefund)}\n\nThis cannot be undone.`, confirmLabel: 'Cancel tournament', tone: 'danger' })) return;
        await withdrawalApi.cancelTournament(tournament._id, { reason: reason.trim(), confirm: true });
      }
      toast.success('Tournament cancelled. Refunds are queued under Payments → Refunds.');
      setMode(null);
      onMutate();
    } catch (error) { toast.error(error.message); } finally { setBusy(false); }
  }

  async function resume() {
    if (!await requestConfirm({ title: 'Resume this tournament?', message: 'Registration stays closed. Generate and publish a new schedule afterwards.', confirmLabel: 'Resume' })) return;
    setBusy(true);
    try {
      await tournamentApi.update(tournament._id, { status: 'closed' });
      toast.success('Tournament resumed');
      onMutate();
    } catch (error) { toast.error(error.message); } finally { setBusy(false); }
  }

  return (
    <div className="space-y-3">
      {confirmDialog}
      <div className="flex flex-wrap gap-2">
        {canResume && <Button size="sm" variant="outline" disabled={busy} onClick={resume}>Resume tournament</Button>}
        {canPostpone && <Button size="sm" variant="outline" disabled={busy} onClick={() => setMode(mode === 'postpone' ? null : 'postpone')}>Postpone</Button>}
        {canCancel && <Button size="sm" variant="destructive" disabled={busy} onClick={() => setMode(mode === 'cancel' ? null : 'cancel')}>Cancel tournament</Button>}
      </div>
      {mode === 'postpone' && (
        <form onSubmit={postpone} className="grid gap-3 rounded-xl border border-border p-3 sm:grid-cols-2">
          <div className="grid min-w-0 gap-1.5 text-sm font-medium"><label htmlFor="postpone-start">New start (Manila)</label>
            <DateTimePicker id="postpone-start" label="New start (Manila)" required value={startsAt} onChange={setStartsAt} />
          </div>
          <div className="grid min-w-0 gap-1.5 text-sm font-medium"><label htmlFor="postpone-end">New end (Manila)</label>
            <DateTimePicker id="postpone-end" label="New end (Manila)" required value={endsAt} onChange={setEndsAt} />
          </div>
          <label className="grid min-w-0 gap-1.5 text-sm font-medium sm:col-span-2">Reason (sent to players, optional)
            <Input maxLength={500} value={reason} onChange={event => setReason(event.target.value)} />
          </label>
          <div className="flex flex-wrap gap-2 sm:col-span-2">
            <Button type="submit" size="sm" disabled={busy}>{busy ? 'Postponing…' : 'Postpone tournament'}</Button>
            <Button type="button" size="sm" variant="outline" onClick={() => setMode(null)}>Close</Button>
          </div>
        </form>
      )}
      {mode === 'cancel' && (
        <form onSubmit={cancel} className="grid gap-3 rounded-xl border border-destructive/30 p-3">
          <p className="text-sm text-muted-foreground">Every entry ends. Paid entries move to the refund queue, court blocks are released, the schedule is unpublished and all players are notified by email and in-app.</p>
          <label className="grid min-w-0 gap-1.5 text-sm font-medium">Reason (sent to players)
            <Input required maxLength={500} value={reason} onChange={event => setReason(event.target.value)} />
          </label>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" size="sm" variant="destructive" disabled={busy}>{busy ? 'Cancelling…' : 'Review and cancel'}</Button>
            <Button type="button" size="sm" variant="outline" onClick={() => setMode(null)}>Keep tournament</Button>
          </div>
        </form>
      )}
    </div>
  );
}
