import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '../../components/ui/Button';
import { FormSelect } from '../../components/ui/FormSelect';
import { withdrawalApi } from '../../lib/api';
import { CANCEL_REASONS } from '../../lib/registrations';

const manila = value => value ? new Intl.DateTimeFormat('en-PH', { timeZone: 'Asia/Manila', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) : null;
const money = value => `₱${Number(value ?? 0).toLocaleString('en-PH')}`;

/**
 * Withdraw an active entry before the cutoff, or send a request to the organizer after it.
 * Shows the refund policy and what happens to the draw before the player confirms.
 */
export default function WithdrawDialog({ entry, onClose, onDone }) {
  const [info, setInfo] = useState(null);
  const [error, setError] = useState('');
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let active = true;
    withdrawalApi.info(entry._id)
      .then(result => { if (active) { setInfo(result?.data ?? null); setError(''); } })
      .catch(failure => { if (active) setError(failure.message); });
    return () => { active = false; };
  }, [entry._id, reloadKey]);

  async function submit(event) {
    event.preventDefault();
    if (!reason) { toast.error('Choose a reason'); return; }
    if (reason === 'other' && !note.trim()) { toast.error('Explain the reason'); return; }
    setBusy(true);
    try {
      const result = await withdrawalApi.withdraw(entry._id, { reason, ...(note.trim() ? { note: note.trim() } : {}) });
      toast.success(result?.data?.mode === 'request'
        ? 'Withdrawal request sent. The organizer will decide.'
        : 'Entry withdrawn. Your partner and the organizers were notified.');
      onDone();
    } catch (failure) {
      toast.error(failure.message);
    } finally {
      setBusy(false);
    }
  }

  const request = info?.mode === 'request';
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <form onSubmit={submit} className="max-h-[90vh] w-full max-w-md space-y-4 overflow-y-auto rounded-2xl bg-card p-6 shadow-xl" noValidate>
        <div className="min-w-0">
          <h2 className="font-display text-lg font-semibold text-foreground">{request ? 'Request withdrawal?' : 'Withdraw this entry?'}</h2>
          <p className="mt-1 break-words text-sm text-muted-foreground">{entry.entryCode} · {entry.tournament?.name ?? 'Tournament'}</p>
        </div>
        {error ? <p role="alert" className="flex flex-wrap items-center gap-2 text-sm text-destructive">{error}
          <Button type="button" size="sm" variant="outline" onClick={() => setReloadKey(value => value + 1)}>Retry</Button>
        </p>
          : !info ? <p role="status" className="text-sm text-muted-foreground">Loading withdrawal rules…</p>
            : info.mode === 'none' || info.mode === 'pending_request'
              ? <p className="text-sm text-muted-foreground">{info.mode === 'pending_request' ? 'Your request is waiting for the organizer.' : info.schedulePublished ? 'The schedule is published; entries can no longer be withdrawn.' : 'This entry can no longer be withdrawn.'}</p>
              : <>
                <ul className="space-y-1.5 text-sm text-muted-foreground">
                  <li>{request
                    ? `The withdrawal cutoff (${manila(info.cutoff)}, Manila) has passed. The organizer decides on your request.`
                    : `You can withdraw until ${manila(info.cutoff) ?? 'the tournament starts'} (Manila).`}</li>
                  {entry.playerIds?.length > 1 && <li>In doubles, withdrawing ends the whole entry. Your partner is notified.</li>}
                  <li>{info.drawLocked
                    ? `The draw is locked. Played results stay; your ${info.unplayedMatches} unplayed match${info.unplayedMatches === 1 ? '' : 'es'} become walkovers for your opponents automatically.`
                    : 'The draw is not locked yet, so your slot is released.'}</li>
                  {info.paid && <li>Paid entry: a refund of up to {money(info.amount)} goes to the organizer’s refund queue and follows the refund policy.</li>}
                </ul>
                {info.paid && (
                  <div className="rounded-lg border border-border bg-muted/20 p-3 text-sm">
                    <p className="text-xs font-medium uppercase text-muted-foreground">Refund policy</p>
                    <p className="whitespace-pre-wrap break-words text-foreground">{info.refundPolicyText || 'No refund policy text was set. Contact the organizer.'}</p>
                  </div>
                )}
                <FormSelect label="Reason" value={reason} onValueChange={setReason}
                  options={[{ value: '', label: 'Choose a reason' }, ...CANCEL_REASONS]} />
                <textarea value={note} onChange={event => setNote(event.target.value)} maxLength={500}
                  placeholder={reason === 'other' ? 'Explain the reason…' : 'Optional note…'}
                  className="min-h-20 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground" />
              </>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" size="sm" onClick={onClose}>Keep entry</Button>
          {info && ['withdraw', 'request'].includes(info.mode) && (
            <Button type="submit" variant="destructive" size="sm" disabled={busy}>
              {busy ? 'Sending…' : request ? 'Send request' : 'Withdraw entry'}
            </Button>
          )}
        </div>
      </form>
    </div>
  );
}
