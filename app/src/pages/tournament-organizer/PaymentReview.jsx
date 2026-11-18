import { ArrowLeft, Check, Eye, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import { FormSelect } from '../../components/ui/FormSelect';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import StatusPill from '../../components/shared/StatusPill';
import { paymentApi } from '../../lib/api';
import { useEditLock } from '../../hooks/use-edit-lock';
import EditLockNotice from '../../components/shared/EditLockNotice';
import { PAYMENT_REJECTION_OPTIONS, paymentTone } from '../../lib/payments';

const money = value => `₱${Number(value ?? 0).toLocaleString('en-PH')}`;
const fmtDateTime = value => (value ? new Date(value).toLocaleString('en-PH', {
  month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Manila',
}) : '—');

const STATUS_TEXT = { to_verify: 'To verify', paid: 'Paid', rejected: 'Rejected', failed: 'Rejected' };

export default function PaymentReviewPage() {
  const { paymentId } = useParams();
  const navigate = useNavigate();
  const [review, setReview] = useState(null);
  const [error, setError] = useState('');
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState('');
  const [opening, setOpening] = useState(false);
  const lock = useEditLock('payment', review?.canDecide ? paymentId : null);

  const load = useCallback(async () => {
    const { data } = await paymentApi.review(paymentId);
    setReview(data);
  }, [paymentId]);

  useEffect(() => {
    let active = true;
    paymentApi.review(paymentId)
      .then(({ data }) => { if (active) { setReview(data); setError(''); } })
      .catch(failure => { if (active) setError(failure.message); });
    return () => { active = false; };
  }, [paymentId]);

  async function openProof() {
    const popup = window.open('', '_blank');
    setOpening(true);
    try {
      const { data } = await paymentApi.proofUrl(paymentId);
      if (popup) popup.location = data.url;
      else window.location = data.url;
    } catch (failure) {
      popup?.close();
      toast.error(failure.message);
    } finally {
      setOpening(false);
    }
  }

  async function decide(action) {
    if (action === 'confirm' && !window.confirm(`Confirm payment of ${money(review.amount)} for ${review.entry.entryCode}?`)) return;
    if (action === 'reject') {
      if (!reason) { toast.error('Choose a rejection reason'); return; }
      if (reason === 'other' && !note.trim()) { toast.error('Add a note for the rejection'); return; }
    }
    setBusy(action);
    try {
      await paymentApi.decide(paymentId, action === 'confirm'
        ? { action: 'confirm' }
        : { action: 'reject', rejectionReason: reason, ...(note.trim() ? { note: note.trim() } : {}) });
      toast.success(action === 'confirm' ? 'Payment confirmed' : 'Proof rejected');
      setReason('');
      setNote('');
      await load();
    } catch (failure) {
      toast.error(failure.message);
    } finally {
      setBusy('');
    }
  }

  if (error) {
    return (
      <Page>
        <PageHeader eyebrow="Entries" title="Payment review" />
        <p className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</p>
        <Button size="sm" variant="outline" className="w-fit" onClick={() => navigate('/organizer/payments')}>
          <ArrowLeft size={14} /> Back to payments
        </Button>
      </Page>
    );
  }
  if (!review) return <Page><p className="text-sm text-muted-foreground">Loading payment…</p></Page>;

  const { entry, decision, canDecide, amountMismatch } = review;

  return (
    <Page>
      <Button variant="link" size="sm" className="h-auto w-fit p-0 text-brand-accent" onClick={() => navigate('/organizer/payments')}>
        <ArrowLeft size={14} /> Back to payments
      </Button>
      <PageHeader
        eyebrow={entry.tournamentName}
        title={entry.players.join(' & ')}
        description={`${entry.entryCode} · ${entry.category}${entry.teamName ? ` · ${entry.teamName}` : ''}`}
      />

      <Card className="border-0 bg-card shadow-sm">
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <CardTitle className="font-display text-xl text-foreground">
                {review.manual ? 'Manual cash payment' : 'Proof of payment'}
              </CardTitle>
              <CardDescription>{review.manual
                ? `Recorded by ${decision?.by || 'the organizer'} · ${fmtDateTime(decision?.at)}`
                : `Sent by ${review.submittedBy || 'a partner'} · ${fmtDateTime(review.submittedAt)}`}</CardDescription>
            </div>
            <StatusPill tone={paymentTone(review.status)} className="capitalize">{STATUS_TEXT[review.status] ?? review.status}</StatusPill>
          </div>
        </CardHeader>
        <CardContent className="space-y-4 text-sm">
          {amountMismatch && (
            <p className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-amber-800">
              The amount on this proof ({money(review.amount)}) is not the entry amount ({money(review.expectedAmount)}). Confirm is blocked; reject with a reason.
            </p>
          )}
          {entry.drawNotice && (
            <p role="status" className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-amber-900">
              This entry is not in the locked draw. Confirming payment will not add it automatically.
              <Link className="ml-1 font-semibold underline" to={`/organizer/brackets?tournament=${encodeURIComponent(entry.tournamentId)}&category=${encodeURIComponent(entry.categoryId)}`}>Review draw</Link>
            </p>
          )}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div><p className="text-xs uppercase text-muted-foreground">Amount paid</p><p className="text-foreground">{money(review.amount)}</p></div>
            <div><p className="text-xs uppercase text-muted-foreground">Expected</p><p className="text-foreground">{money(review.expectedAmount)}</p></div>
            <div><p className="text-xs uppercase text-muted-foreground">Reference</p><p className="break-all font-mono text-foreground">{review.reference || '—'}</p></div>
            <div><p className="text-xs uppercase text-muted-foreground">Method</p><p className="text-foreground">
              {{ cash: 'Cash / in person', gcash: 'GCash', bank: 'Bank transfer' }[review.method] ?? review.method}
            </p></div>
          </div>
          {entry.jerseyOption && review.jerseySizes.length > 0 && (
            <div>
              <p className="text-xs uppercase text-muted-foreground">Jersey sizes</p>
              <ul className="list-disc pl-5 text-foreground">
                {review.jerseySizes.map(item => <li key={item.playerName}>{item.playerName}: {item.size}</li>)}
              </ul>
            </div>
          )}
          {review.proof ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border p-3">
              <div className="min-w-0">
                <p className="break-words font-medium text-foreground">{review.proof.originalName || 'Payment proof'}</p>
                <p className="text-xs text-muted-foreground">{review.proof.contentType}</p>
              </div>
              <Button size="sm" variant="outline" disabled={opening} onClick={openProof}>
                <Eye size={14} /> {opening ? 'Opening…' : 'View proof'}
              </Button>
            </div>
          ) : (
            <p className="text-muted-foreground">No proof file on record.</p>
          )}
        </CardContent>
      </Card>

      <Card className="border-0 bg-card shadow-sm">
        <CardHeader>
          <CardTitle className="font-display text-lg text-foreground">Entry</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <div><p className="text-xs uppercase text-muted-foreground">Entry status</p><p className="capitalize text-foreground">{entry.status.replaceAll('_', ' ')}</p></div>
          <div><p className="text-xs uppercase text-muted-foreground">Payment deadline</p><p className="text-foreground">{fmtDateTime(entry.paymentDeadline)}</p></div>
          <div className="sm:col-span-2"><p className="text-xs uppercase text-muted-foreground">Players</p><p className="break-words text-foreground">{entry.players.join(' & ')}</p></div>
        </CardContent>
      </Card>

      {canDecide && <EditLockNotice lock={lock} />}
      {canDecide ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card className="border-0 bg-card shadow-sm">
            <CardHeader>
              <CardTitle className="font-display text-lg text-foreground">Confirm payment</CardTitle>
              <CardDescription>The entry becomes active and the players are told they are ready to compete.</CardDescription>
            </CardHeader>
            <CardContent>
              <Button className="bg-brand-accent text-white hover:bg-[#094d12]" disabled={Boolean(busy) || !lock.canEdit || amountMismatch} onClick={() => decide('confirm')}>
                <Check size={15} /> {busy === 'confirm' ? 'Confirming…' : 'Confirm payment'}
              </Button>
            </CardContent>
          </Card>
          <Card className="border-0 bg-card shadow-sm">
            <CardHeader>
              <CardTitle className="font-display text-lg text-foreground">Reject proof</CardTitle>
              <CardDescription>The player can send a new proof before the deadline.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <FormSelect
                label="Rejection reason"
                value={reason}
                onValueChange={setReason}
                options={[{ value: '', label: 'Choose a reason' }, ...PAYMENT_REJECTION_OPTIONS]}
              />
              <textarea
                value={note}
                onChange={event => setNote(event.target.value)}
                maxLength={1000}
                placeholder={reason === 'other' ? 'Explain the rejection…' : 'Optional note to the player…'}
                className="min-h-20 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground shadow-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
              />
              <Button variant="destructive" disabled={Boolean(busy) || !lock.canEdit} onClick={() => decide('reject')}>
                <X size={15} /> {busy === 'reject' ? 'Rejecting…' : 'Reject proof'}
              </Button>
            </CardContent>
          </Card>
        </div>
      ) : decision ? (
        <Card className="border-0 bg-card shadow-sm">
          <CardHeader>
            <CardTitle className="font-display text-lg text-foreground">Decision</CardTitle>
            <CardDescription>This decision is final and the page is read-only.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
            <div><p className="text-xs uppercase text-muted-foreground">Outcome</p><p className="capitalize text-foreground">{decision.status === 'paid' ? 'Confirmed' : 'Rejected'}</p></div>
            <div><p className="text-xs uppercase text-muted-foreground">Decided by</p><p className="text-foreground">{decision.by || '—'}</p></div>
            <div><p className="text-xs uppercase text-muted-foreground">Decided at</p><p className="text-foreground">{fmtDateTime(decision.at)}</p></div>
            {decision.reason && <div><p className="text-xs uppercase text-muted-foreground">Reason</p><p className="text-foreground">{decision.reason}</p></div>}
            {decision.note && <div className="sm:col-span-2 lg:col-span-3"><p className="text-xs uppercase text-muted-foreground">Note</p><p className="text-foreground">{decision.note}</p></div>}
          </CardContent>
        </Card>
      ) : (
        <p className="text-sm text-muted-foreground">No decision is needed: the entry is not waiting for payment review.</p>
      )}
    </Page>
  );
}
