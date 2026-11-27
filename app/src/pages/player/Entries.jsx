import { CalendarDays, ChevronDown, Check, CreditCard, ShieldAlert, Swords, Trash2, UserRound, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { Button } from '../../components/ui/Button';
import { Card, CardContent } from '../../components/ui/card';
import { FormSelect } from '../../components/ui/FormSelect';
import CollectionViewToggle from '../../components/shared/CollectionViewToggle';
import { useConfirm } from '../../hooks/use-confirm';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import Pager from '../../components/shared/Pager';
import StatusPill from '../../components/shared/StatusPill';
import { useCollectionView } from '../../hooks/use-collection-view';
import { entryApi } from '../../lib/api';
import { CANCEL_REASONS } from '../../lib/registrations';
import WithdrawDialog from './WithdrawDialog';

const PAGE_SIZE = 10;

const STATUS_TONES = {
  submitted: 'info', pending_partner: 'warning', under_review: 'info',
  approved: 'success', payment_submitted: 'warning', active: 'success',
  confirmed: 'success', waitlisted: 'neutral', cancelled: 'danger', rejected: 'danger',
  withdrawn: 'danger', expired: 'neutral', disqualified: 'danger',
};
const REFUND_LABELS = { refund_pending: 'Refund pending', refunded: 'Refunded', refund_denied: 'Refund denied' };

const GENDERS = { mens: "Men's", womens: "Women's", mixed: 'Mixed' };

function categoryLabel(category) {
  if (!category) return 'Category';
  const gender = GENDERS[category.gender] ?? category.gender;
  const type = category.type === 'doubles' ? 'Doubles' : 'Singles';
  return [gender, type, category.ageGroup, category.levelLabel].filter(Boolean).join(' · ');
}

function fmt(value) {
  if (!value) return '';
  return new Date(value).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' });
}

export default function MyEntriesPage() {
  const [params] = useSearchParams();
  const entryId = params.get('entryId') || '';
  return <Entries key={entryId} entryId={entryId} />;
}

function Entries({ entryId }) {
  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [cancelTarget, setCancelTarget] = useState(null);
  const [withdrawTarget, setWithdrawTarget] = useState(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelNote, setCancelNote] = useState('');
  const [page, setPage] = useState(0);
  const [collectionView, setCollectionView] = useCollectionView('player-entries');
  const [requestConfirm, confirmDialog] = useConfirm();

  const load = useCallback(async () => {
    const { data } = await entryApi.mine(entryId ? { entryId } : undefined);
    setEntries(data ?? []);
  }, [entryId]);

  useEffect(() => {
    let active = true;
    entryApi.mine(entryId ? { entryId } : undefined)
      .then(({ data }) => { if (active) { setEntries(data ?? []); setError(''); } })
      .catch(failure => { if (active) setError(failure.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [entryId]);

  const respond = async (entry, action) => {
    const accepting = action === 'accept';
    if (!await requestConfirm({
      title: accepting ? 'Accept this invitation?' : 'Decline this invitation?',
      message: accepting ? 'The entry will go to the organizer for review.' : 'The entry invitation will be closed.',
      confirmLabel: accepting ? 'Accept invitation' : 'Decline invitation',
    })) return;
    setBusy(entry._id);
    try {
      if (entry.status === 'pending_invitee') {
        await entryApi.respondInvite(entry._id, action);
      } else {
        await entryApi.respond(entry._id, action);
      }
      toast.success(action === 'accept' ? 'Invite accepted' : 'Invite declined');
      await load();
    } catch (failure) {
      toast.error(failure.message);
    } finally {
      setBusy('');
    }
  };

  const uploadGuestDoc = async (entry, index, kind, file) => {
    if (!file) return;
    if (!await requestConfirm({ title: 'Upload this guest document?', message: `Share ${file.name} with the tournament organizer for review.`, confirmLabel: 'Upload document' })) return;
    setBusy(`${entry._id}-guest-${kind}`);
    try {
      await entryApi.uploadGuestDocument(entry._id, index, kind, file);
      toast.success('Guest document uploaded');
      await load();
    } catch (failure) {
      toast.error(failure.message);
    } finally {
      setBusy('');
    }
  };

  const removeEntry = async entry => {
    if (!await requestConfirm({ title: 'Remove this entry?', message: 'Remove this entry from My entries? The organizer keeps its record.', confirmLabel: 'Remove', tone: 'danger' })) return;
    setBusy(entry._id);
    try {
      await entryApi.archive(entry._id);
      setEntries(current => current.filter(item => item._id !== entry._id));
      toast.success('Entry removed from your list');
    } catch (failure) {
      toast.error(failure.message);
    } finally {
      setBusy('');
    }
  };

  const openCancel = entry => {
    setCancelReason('');
    setCancelNote('');
    setCancelTarget(entry);
  };

  const submitCancel = async event => {
    event.preventDefault();
    if (!cancelReason) { toast.error('Choose a cancellation reason'); return; }
    if (cancelReason === 'other' && !cancelNote.trim()) { toast.error('Explain the cancellation reason'); return; }
    const entry = cancelTarget;
    setBusy(entry._id);
    try {
      await entryApi.cancel(entry._id, {
        reason: cancelReason,
        ...(cancelNote.trim() ? { note: cancelNote.trim() } : {}),
      });
      toast.success('Entry cancelled');
      setCancelTarget(null);
      await load();
    } catch (failure) {
      toast.error(failure.message);
    } finally {
      setBusy('');
    }
  };

  const pageCount = Math.max(1, Math.ceil(entries.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount - 1);
  const pageEntries = entries.slice(safePage * PAGE_SIZE, safePage * PAGE_SIZE + PAGE_SIZE);

  return (
    <Page className="dashboard-overview">
      <PageHeader
        title="My entries"
        description="Track your tournament entries, respond to partner invites, and cancel before the deadline."
        actions={entries.length > 0 && <CollectionViewToggle view={collectionView} onChange={setCollectionView} label="Entry layout" />}
      />
      {entryId && <Link to="/player/entries" className="text-sm font-medium text-brand-accent hover:underline">View all entries</Link>}

      {error && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</p>}

      {loading ? (
        <p className="text-sm text-muted-foreground">Loading entries…</p>
      ) : entryId && !entries.length ? (
        !error && <p role="status">This entry is no longer available.</p>
      ) : entries.length === 0 ? (
        <Card className="border-0 bg-card shadow-sm">
          <CardContent className="py-12 text-center">
            <Swords className="mx-auto text-muted-foreground" size={28} />
            <p className="mt-3 text-sm text-muted-foreground">You have not entered a tournament yet.</p>
            <Button size="sm" nativeButton={false} render={<Link to="/player/tournaments" />} className="mt-4 bg-brand-accent text-white hover:bg-[#094d12]">Browse tournaments</Button>
          </CardContent>
        </Card>
      ) : (
        <div className="card-collection grid gap-4 lg:grid-cols-2" data-view={collectionView}>
          {pageEntries.map(entry => (
            <Card key={entry._id} className="entry-summary-card">
              <details open={entryId ? true : undefined}>
                <summary className="entry-summary">
                  <span className="min-w-0">
                    <span className="block break-words font-display font-semibold">{entry.tournament?.name ?? 'Tournament'}</span>
                    <span className="block break-words text-sm text-muted-foreground">{categoryLabel(entry.category)}</span>
                  </span>
                  <StatusPill tone={STATUS_TONES[entry.status] ?? 'neutral'} className="capitalize">{String(entry.status).replaceAll('_', ' ')}</StatusPill>
                  <span className="entry-disclosure"><span className="when-closed">View more details</span><span className="when-open">Hide details</span><ChevronDown size={15} aria-hidden="true" /></span>
                </summary>
                <CardContent className="space-y-3 border-t border-border py-3">
                <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-muted-foreground">
                  {(entry.players ?? []).length > 0 && (
                    <span className="min-w-0 break-words">Player{(entry.players ?? []).length > 1 ? 's' : ''}: {(entry.players ?? []).map(player => player.name).filter(Boolean).join(' & ')}</span>
                  )}
                  {(entry.guests ?? []).length > 0 && (
                    <span className="min-w-0 break-words">Guest{(entry.guests ?? []).length > 1 ? 's' : ''}: {(entry.guests ?? []).map(guest => [guest.firstName, guest.lastName].filter(Boolean).join(' ')).join(' & ')}</span>
                  )}
                  {entry.registrant && entry.status === 'pending_invitee' && (
                    <span className="min-w-0 break-words">Invitee: {entry.registrant.name} · responds by {entry.registrant.expiresAt ? fmt(entry.registrant.expiresAt) : '—'}</span>
                  )}
                  {entry.submittedAt && <span className="flex items-center gap-1.5"><CalendarDays size={14} /> Submitted {fmt(entry.submittedAt)}</span>}
                  {entry.teamName && <span className="min-w-0 break-words">Team: {entry.teamName}</span>}
                  {entry.amount != null && <span>Entry fee: ₱{Number(entry.amount).toLocaleString()}</span>}
                  {entry.tournament?.perPlayerCategoryLimit && (
                    <span>Categories entered: {entry.tournament.enteredCategoryCount ?? 1} of {entry.tournament.perPlayerCategoryLimit}</span>
                  )}
                </div>

                {entry.partner && (
                  <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-muted/20 p-3 text-sm">
                    <UserRound size={15} className="text-muted-foreground" />
                    <span className="font-medium text-foreground">
                      {entry.canRespond && entry.submitter ? `Invited by ${entry.submitter.name}` : (entry.partner.name || 'Partner')}
                    </span>
                    <StatusPill tone={entry.partner.status === 'accepted' ? 'success' : entry.partner.status === 'pending' ? 'warning' : 'danger'} className="capitalize">
                      {entry.partner.status}
                    </StatusPill>
                    {entry.partner.status === 'pending' && entry.partner.expiresAt && (
                      <span className="text-xs text-muted-foreground">Respond by {fmt(entry.partner.expiresAt)}</span>
                    )}
                  </div>
                )}

                {(entry.guests ?? []).length > 0 && !['approved', 'active'].includes(entry.status) && (
                  <div className="space-y-2 rounded-lg border border-border bg-muted/20 p-3 text-sm">
                    <p className="text-xs font-semibold uppercase text-muted-foreground">Guest documents (validated by the organizer)</p>
                    {['valid_id', 'birth_certificate', 'guardian_id'].map(kind => (
                      <div key={kind} className="flex items-center justify-between gap-3">
                        <span>{kind.replaceAll('_', ' ')}</span>
                        <label className="cursor-pointer rounded-lg border border-border px-3 py-1.5 text-xs hover:bg-muted">
                          Upload
                          <input type="file" className="hidden" accept="image/*,.pdf" onChange={event => { void uploadGuestDoc(entry, 0, kind, event.target.files?.[0]); event.target.value = ''; }} />
                        </label>
                      </div>
                    ))}
                  </div>
                )}

                {entry.entryCode && (
                  <div className="flex flex-wrap gap-x-5 gap-y-2 rounded-lg border border-border bg-muted/20 p-3 text-sm">
                    <span>Entry code: <span className="font-mono font-semibold text-foreground">{entry.entryCode}</span></span>
                    {entry.paymentDeadline && <span>Pay by: {fmt(entry.paymentDeadline)}</span>}
                    {entry.status === 'approved' && entry.paymentStatus === 'unpaid' && (
                      <span className="text-muted-foreground">Your slot is held until the payment deadline.</span>
                    )}
                    {entry.paymentHandledBy && entry.paymentStatus === 'unpaid' && (
                      <span className="text-muted-foreground">Payment is handled by {entry.paymentHandledBy}.</span>
                    )}
                  </div>
                )}

                {entry.status === 'rejected' && entry.rejectionReason && (
                  <p className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
                    Rejected: {entry.rejectionReason}{entry.rejectionNote ? ` — ${entry.rejectionNote}` : ''}
                  </p>
                )}

                {['cancelled', 'withdrawn'].includes(entry.status) && entry.cancelReason && (
                  <p className="break-words text-sm text-muted-foreground">{entry.status === 'withdrawn' ? 'Withdrawn' : 'Cancelled'}: {entry.cancelReason}</p>
                )}

                {entry.refundStatus && (
                  <p className="text-sm text-muted-foreground">
                    <StatusPill tone={entry.refundStatus === 'refunded' ? 'success' : entry.refundStatus === 'refund_denied' ? 'danger' : 'warning'}>
                      {REFUND_LABELS[entry.refundStatus]}
                    </StatusPill>
                    <span className="ml-2">The organizer records refunds manually under the refund policy.</span>
                  </p>
                )}

                {entry.withdrawalRequest?.status === 'pending' && (
                  <p className="text-sm text-muted-foreground">Withdrawal request sent. Waiting for the organizer.</p>
                )}
                {entry.withdrawalRequest?.status === 'denied' && entry.status !== 'withdrawn' && (
                  <p className="break-words text-sm text-muted-foreground">Your withdrawal request was denied{entry.withdrawalRequest.decisionNote ? `: ${entry.withdrawalRequest.decisionNote}` : ''}.</p>
                )}

                {!entry.canCancel && entry.paymentStatus !== 'unpaid' && ['approved', 'payment_submitted', 'active'].includes(entry.status) && (
                  <p className="flex items-start gap-2 rounded-lg border border-border bg-muted/20 p-3 text-sm text-muted-foreground">
                    <ShieldAlert size={15} className="mt-0.5 shrink-0" />
                    <span>
                      This entry is paid. Withdrawals and refunds follow the tournament refund policy:{' '}
                      {entry.tournament?.payment?.refundPolicyText || 'contact the tournament organizer for details.'}
                    </span>
                  </p>
                )}

                {entry.payment?.status === 'failed' && entry.status === 'approved' && (
                  <p className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
                    Your payment proof was rejected: {entry.payment.rejectionReason}{entry.payment.rejectionNote ? ` — ${entry.payment.rejectionNote}` : ''}. Send a new one before the deadline.
                  </p>
                )}

                {entry.payment?.status === 'pending' && (
                  <p className="text-sm text-muted-foreground">Payment proof sent. Waiting for the organizer to review it.</p>
                )}

                {(entry.canRespond || entry.canCancel || entry.canPay || entry.canWithdraw || entry.canArchive) && (
                  <div className="flex flex-col gap-2 border-t border-border pt-3 max-sm:[&_[data-slot=button]]:w-full sm:flex-row sm:flex-wrap">
                    {entry.canPay && (
                      <Button size="sm" nativeButton={false} render={<Link to={`/player/entries/${entry._id}/payment`} />} className="bg-brand-accent text-white hover:bg-[#094d12]">
                        <CreditCard size={14} /> {entry.payment?.status === 'failed' ? 'Send new proof' : 'Pay'}
                      </Button>
                    )}
                    {entry.canRespond && (
                      <>
                        <Button size="sm" className="bg-brand-accent text-white hover:bg-[#094d12]" disabled={busy === entry._id} onClick={() => respond(entry, 'accept')}>
                          <Check size={14} /> Accept invite
                        </Button>
                        <Button size="sm" variant="outline" disabled={busy === entry._id} onClick={() => respond(entry, 'decline')}>
                          <X size={14} /> Decline
                        </Button>
                      </>
                    )}
                    {entry.canCancel && (
                      <Button size="sm" variant="destructive" disabled={busy === entry._id} onClick={() => openCancel(entry)}>
                        Cancel entry
                      </Button>
                    )}
                    {entry.canWithdraw && (
                      <Button size="sm" variant="outline" disabled={busy === entry._id} onClick={() => setWithdrawTarget(entry)}>
                        Withdraw
                      </Button>
                    )}
                    {entry.canArchive && (
                      <Button size="sm" variant="outline" disabled={busy === entry._id} onClick={() => removeEntry(entry)}>
                        <Trash2 size={14} /> {busy === entry._id ? 'Removing…' : 'Remove'}
                      </Button>
                    )}
                  </div>
                )}
                </CardContent>
              </details>
            </Card>
          ))}
        </div>
      )}

      {entries.length > PAGE_SIZE && (
        <div className="flex justify-end">
          <Pager
            page={safePage}
            pageCount={pageCount}
            label={`Page ${safePage + 1} of ${pageCount}`}
            onPrev={() => setPage(current => Math.max(0, current - 1))}
            onNext={() => setPage(current => Math.min(pageCount - 1, current + 1))}
          />
        </div>
      )}

      {withdrawTarget && (
        <WithdrawDialog entry={withdrawTarget} onClose={() => setWithdrawTarget(null)}
          onDone={() => { setWithdrawTarget(null); load(); }} />
      )}
      {confirmDialog}

      {cancelTarget && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center sm:p-4">
          <form onSubmit={submitCancel} className="max-h-[90dvh] w-full max-w-md space-y-4 overflow-y-auto rounded-2xl bg-card p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-xl sm:p-6" noValidate>
            <div>
              <h2 className="font-display text-lg font-semibold text-foreground">Cancel this entry?</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                {cancelTarget.tournament?.name ?? 'Tournament'} · {categoryLabel(cancelTarget.category)}. The slot is released and the organizers are notified.
              </p>
            </div>
            <FormSelect
              label="Cancellation reason"
              value={cancelReason}
              onValueChange={setCancelReason}
              options={[{ value: '', label: 'Choose a reason' }, ...CANCEL_REASONS]}
            />
            <textarea
              value={cancelNote}
              onChange={event => setCancelNote(event.target.value)}
              maxLength={500}
              placeholder={cancelReason === 'other' ? 'Explain the reason…' : 'Optional note…'}
              className="min-h-20 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground shadow-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
            />
            <div className="flex justify-end gap-2 max-sm:*:flex-1">
              <Button type="button" variant="outline" size="sm" onClick={() => setCancelTarget(null)}>Keep entry</Button>
              <Button type="submit" variant="destructive" size="sm" disabled={busy === cancelTarget._id}>
                {busy === cancelTarget._id ? 'Cancelling…' : 'Cancel entry'}
              </Button>
            </div>
          </form>
        </div>
      )}
    </Page>
  );
}
