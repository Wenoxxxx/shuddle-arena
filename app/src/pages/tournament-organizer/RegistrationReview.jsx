import PrivatePicture from '../../components/profile/PrivatePicture';
import { ArrowLeft, Check, FileText, ShieldAlert, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import { FormSelect } from '../../components/ui/FormSelect';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import StatusPill from '../../components/shared/StatusPill';
import { registrationApi, entryApi, organizerGuestApi } from '../../lib/api';
import { useEditLock } from '../../hooks/use-edit-lock';
import EditLockNotice from '../../components/shared/EditLockNotice';
import {
  DOCUMENT_REJECTION_REASONS, ENTRY_STATUS_TONES, PAYMENT_TONES, REJECTION_REASONS, GUEST_DOCUMENT_REJECTION_REASONS,
  categoryLabel, entryName, statusLabel,
} from '../../lib/registrations';

function fmt(value) {
  if (!value) return '—';
  return new Date(value).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' });
}

function fmtDateTime(value) {
  if (!value) return '—';
  return new Date(value).toLocaleString('en-PH', {
    month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit',
  });
}

function PlayerCard({ entryId, player, onView, viewing }) {
  return (
    <Card className="border-0 bg-card shadow-sm">
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2 font-display text-lg text-foreground">
              <PrivatePicture subjectId={player.id} entryId={entryId} profile={player} size="full" /><span className="min-w-0 break-words">{player.name}</span>
            </CardTitle>
            <CardDescription>
              {[player.age != null ? `${player.age} years old` : null, player.sex, player.team]
                .filter(Boolean).join(' · ')}
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {player.verificationStatus === 'verified' ? (
              <span className="inline-flex flex-wrap items-center gap-1.5">
                <StatusPill tone="success">Verified</StatusPill>
                {player.tournamentPlayerId && <span className="font-mono text-xs text-muted-foreground">{player.tournamentPlayerId}</span>}
              </span>
            ) : (
              <StatusPill tone="warning" className="capitalize">Verification {player.verificationStatus ?? 'none'}</StatusPill>
            )}
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <div className="grid gap-2 sm:grid-cols-2">
          <div><p className="text-xs uppercase text-muted-foreground">Address</p><p className="break-words text-foreground">{player.address || '—'}</p></div>
          <div><p className="text-xs uppercase text-muted-foreground">Contact</p><p className="break-words text-foreground">{[player.phone, player.email].filter(Boolean).join(' · ') || '—'}</p></div>
        </div>

        <div className="space-y-2 rounded-xl border border-border bg-muted/10 p-3">
          <p className="text-xs font-semibold uppercase text-muted-foreground">Documents</p>
          {player.requiredDocuments.map((required) => {
            const document = player.documents.find(item => item.kind === required.kind);
            return (
              <div key={required.kind} className="flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-foreground">
                  <FileText size={14} className="text-muted-foreground" /> {required.label}
                </span>
                {document ? (
                  <Button
                    size="xs"
                    variant="link"
                    className="h-auto p-0 text-brand-accent"
                    disabled={viewing === document.id}
                    onClick={() => onView(document)}
                  >
                    {viewing === document.id ? 'Opening…' : 'View document'}
                  </Button>
                ) : (
                  <StatusPill tone="danger">Missing</StatusPill>
                )}
              </div>
            );
          })}
          {player.documents.filter(document => !player.requiredDocuments.some(required => required.kind === document.kind)).length > 0 && (
            <p className="text-xs text-muted-foreground">Additional documents are on file.</p>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

function GuestCard({ guest, onViewGuest, viewing, onEdit, frozen }) {
  const [editing, setEditing] = useState(false);
  const [team, setTeam] = useState(guest.teamName ?? guest.team ?? '');
  const [saving, setSaving] = useState(false);
  const save = async () => {
    setSaving(true);
    try {
      await onEdit(guest.index, { team });
      setEditing(false);
    } finally {
      setSaving(false);
    }
  };
  return (
    <Card className="border-0 bg-card shadow-sm">
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2 font-display text-lg text-foreground">
              <span className="min-w-0 break-words">{guest.name}</span>
            </CardTitle>
            <CardDescription>
              {[guest.age != null ? `${guest.age} years old` : null, guest.sex, guest.city, guest.team]
                .filter(Boolean).join(' · ')}
              {guest.relationship ? ` · ${guest.relationship}` : ''}
            </CardDescription>
          </div>
          <StatusPill tone="info">Guest</StatusPill>
        </div>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <div className="space-y-2 rounded-xl border border-border bg-muted/10 p-3">
          <p className="text-xs font-semibold uppercase text-muted-foreground">Documents</p>
          {guest.requiredDocuments.map(required => {
            const document = guest.documents.find(item => item.kind === required.kind);
            return (
              <div key={required.kind} className="flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-foreground">
                  <FileText size={14} className="text-muted-foreground" /> {required.label}
                </span>
                {document ? (
                  <Button size="xs" variant="link" className="h-auto p-0 text-brand-accent"
                    disabled={viewing === document.id} onClick={() => onViewGuest(document)}>
                    {viewing === document.id ? 'Opening…' : 'View document'}
                  </Button>
                ) : (
                  <StatusPill tone="danger">Missing</StatusPill>
                )}
              </div>
            );
          })}
        </div>
        {!frozen && (
          editing ? (
            <div className="flex flex-wrap items-end gap-2">
              <label className="grid gap-1 text-xs">Team
                <input className="h-9 rounded-lg border border-border bg-background px-3 text-sm" value={team} maxLength={120} onChange={event => setTeam(event.target.value)} />
              </label>
              <Button size="xs" disabled={saving} onClick={save}>{saving ? 'Saving…' : 'Save'}</Button>
              <Button size="xs" variant="ghost" onClick={() => setEditing(false)}>Cancel</Button>
            </div>
          ) : (
            <Button size="xs" variant="outline" onClick={() => setEditing(true)}>Edit guest details</Button>
          )
        )}
        {frozen && <p className="text-xs text-muted-foreground">Guest details freeze once the entry is approved.</p>}
      </CardContent>
    </Card>
  );
}

export default function RegistrationReviewPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [entry, setEntry] = useState(null);
  const [error, setError] = useState('');
  const [rejectionReason, setRejectionReason] = useState('');
  const [note, setNote] = useState('');
  const [documentPlayer, setDocumentPlayer] = useState('');
  const [documentGuest, setDocumentGuest] = useState('');
  const [busy, setBusy] = useState('');
  const [viewing, setViewing] = useState('');
  const [cancelReason, setCancelReason] = useState('');
  const lock = useEditLock('registration', entry?.status === 'under_review' ? entry._id : null);

  const load = useCallback(async () => {
    try {
      const { data } = await registrationApi.detail(id);
      setEntry(data);
      setError('');
    } catch (failure) {
      setError(failure.message);
    }
  }, [id]);

  useEffect(() => {
    let active = true;
    registrationApi.detail(id)
      .then(({ data }) => { if (active) { setEntry(data); setError(''); } })
      .catch(failure => { if (active) setError(failure.message); });
    return () => { active = false; };
  }, [id]);

  async function openDocument(document) {
    const popup = window.open('', '_blank');
    setViewing(document.id);
    try {
      const { data } = await registrationApi.documentUrl(entry._id, document.id);
      if (popup) popup.location = data.url;
      else window.location = data.url;
    } catch (failure) {
      popup?.close();
      toast.error(failure.message);
    } finally {
      setViewing('');
    }
  }

  async function openGuestDocument(document) {
    const popup = window.open('', '_blank');
    setViewing(document.id);
    try {
      const { data } = await entryApi.guestDocumentUrl(document.id);
      if (popup) popup.location = data.url;
      else window.location = data.url;
    } catch (failure) {
      popup?.close();
      toast.error(failure.message);
    } finally {
      setViewing('');
    }
  }

  async function editGuest(index, body) {
    try {
      const { data } = await organizerGuestApi.update(entry._id, index, body);
      setEntry(data);
      toast.success('Guest details updated');
    } catch (failure) {
      toast.error(failure.message);
    }
  }

  async function decide(action) {
    if (action === 'reject') {
      if (!rejectionReason) { toast.error('Choose a rejection reason'); return; }
      if (DOCUMENT_REJECTION_REASONS.includes(rejectionReason) && !documentPlayer) {
        toast.error('Choose which player needs to fix their document');
        return;
      }
      if (GUEST_DOCUMENT_REJECTION_REASONS.includes(rejectionReason) && documentGuest === '') {
        toast.error('Choose which guest needs to fix their document');
        return;
      }
      if (rejectionReason === 'other' && !note.trim()) {
        toast.error('Add a note for the rejection');
        return;
      }
    } else if (!window.confirm(`Approve ${entryName(entry)}?`)) return;

    setBusy(action);
    try {
      await registrationApi.decide(entry._id, action === 'approve'
        ? { action: 'approve' }
        : {
          action: 'reject',
          rejectionReason,
          ...(note.trim() ? { note: note.trim() } : {}),
          ...(DOCUMENT_REJECTION_REASONS.includes(rejectionReason) ? { playerId: documentPlayer } : {}),
          ...(GUEST_DOCUMENT_REJECTION_REASONS.includes(rejectionReason) ? { guestIndex: Number(documentGuest) } : {}),
        });
      toast.success(action === 'approve' ? 'Entry approved' : 'Entry rejected');
      setRejectionReason('');
      setNote('');
      setDocumentPlayer('');
      setDocumentGuest('');
      await load();
    } catch (failure) {
      toast.error(failure.message);
    } finally {
      setBusy('');
    }
  }

  // The server answers CONFIRMATION_REQUIRED with the refund and bracket outcome first.
  async function cancelEntry() {
    const reason = cancelReason.trim();
    if (reason.length < 3) { toast.error('Explain why the entry is cancelled'); return; }
    setBusy('cancel');
    try {
      try {
        await registrationApi.cancel(entry._id, { reason });
      } catch (failure) {
        if (failure.code !== 'CONFIRMATION_REQUIRED') throw failure;
        if (!window.confirm(failure.message)) return;
        await registrationApi.cancel(entry._id, { reason, confirm: true });
      }
      toast.success('Entry cancelled');
      setCancelReason('');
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
        <PageHeader eyebrow="Entries" title="Registration review" />
        <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">{error}</div>
        <Button size="sm" variant="outline" className="mt-4 w-fit" onClick={() => navigate('/organizer/registrations')}>
          <ArrowLeft size={14} /> Back to registrations
        </Button>
      </Page>
    );
  }
  if (!entry) {
    return <Page><p className="text-sm text-muted-foreground">Loading registration…</p></Page>;
  }

  const reviewing = entry.status === 'under_review';
  const warnings = [
    ...(entry.flags?.categoryLimit ?? []),
    entry.flags?.duplicateEntry,
    ...(entry.flags?.duplicateAccounts ?? []),
    ...(entry.flags?.missingDocuments ?? []),
    entry.flags?.partnerConfirmed === false ? 'The doubles partner has not accepted the invite.' : null,
    entry.flags?.paymentDeadlineSet === false ? 'The tournament has no payment deadline set; approval will not set one.' : null,
  ].filter(Boolean);
  const needsPlayerChoice = DOCUMENT_REJECTION_REASONS.includes(rejectionReason);
  const needsGuestChoice = GUEST_DOCUMENT_REJECTION_REASONS.includes(rejectionReason);
  const canCancel = Boolean(entry.canOrganizerCancel);

  return (
    <Page>
      <Button variant="link" size="sm" className="h-auto w-fit p-0 text-brand-accent" onClick={() => navigate('/organizer/registrations')}>
        <ArrowLeft size={14} /> Back to registrations
      </Button>
      <PageHeader
        eyebrow={entry.tournament?.name ?? 'Registration'}
        title={entryName(entry)}
        description={`${categoryLabel(entry.category)}${entry.teamName ? ` · ${entry.teamName}` : ''}`}
      />

      <Card className="border-0 bg-card shadow-sm">
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <CardTitle className="font-display text-xl text-foreground">Entry summary</CardTitle>
              <CardDescription>Submitted {fmt(entry.submittedAt ?? entry.createdAt)}</CardDescription>
            </div>
            <div className="flex flex-wrap gap-2">
              <StatusPill tone={ENTRY_STATUS_TONES[entry.status] ?? 'neutral'} className="capitalize">{statusLabel(entry.status)}</StatusPill>
              <StatusPill tone={PAYMENT_TONES[entry.paymentStatus] ?? 'neutral'} className="capitalize">{entry.paymentStatus ?? 'unpaid'}</StatusPill>
            </div>
          </div>
        </CardHeader>
        <CardContent className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <div><p className="text-xs uppercase text-muted-foreground">Category</p><p className="break-words text-foreground">{categoryLabel(entry.category)}</p></div>
          <div><p className="text-xs uppercase text-muted-foreground">Entry fee</p><p className="text-foreground">{entry.amount != null ? `₱${Number(entry.amount).toLocaleString()}` : '—'}</p></div>
          <div><p className="text-xs uppercase text-muted-foreground">Entry code</p><p className="break-all font-mono text-foreground">{entry.entryCode || 'Issued after approval'}</p></div>
          <div><p className="text-xs uppercase text-muted-foreground">Payment deadline</p><p className="text-foreground">{fmt(entry.paymentDeadline ?? entry.tournament?.payment?.paymentDeadline)}</p></div>
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        {entry.players.map(player => <PlayerCard key={`${entry._id}-${player.id}`} entryId={entry._id} player={player} onView={openDocument} viewing={viewing} />)}
        {(entry.guests ?? []).map(guest => <GuestCard key={`${entry._id}-guest-${guest.index}`} guest={guest} onViewGuest={openGuestDocument} viewing={viewing} onEdit={editGuest} frozen={['approved', 'active'].includes(entry.status)} />)}
      </div>

      <Card className="border-0 bg-card shadow-sm">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 font-display text-lg text-foreground">
            <ShieldAlert size={18} /> Screening flags
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          {warnings.length === 0 ? (
            <p className="text-muted-foreground">No screening warnings.</p>
          ) : warnings.map((warning, index) => (
            <p key={index} className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-amber-800">{warning}</p>
          ))}
        </CardContent>
      </Card>

      {reviewing && <EditLockNotice lock={lock} />}
      {reviewing ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card className="border-0 bg-card shadow-sm">
            <CardHeader>
              <CardTitle className="font-display text-lg text-foreground">Approve entry</CardTitle>
              <CardDescription>
                Approving holds a slot, issues a unique entry code, and starts the payment deadline. Identity is decided by Super Admin verification, not here.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button className="bg-brand-accent text-white hover:bg-[#094d12]" disabled={Boolean(busy) || !lock.canEdit} onClick={() => decide('approve')}>
                <Check size={15} /> {busy === 'approve' ? 'Approving…' : 'Approve entry'}
              </Button>
            </CardContent>
          </Card>

          <Card className="border-0 bg-card shadow-sm">
            <CardHeader>
              <CardTitle className="font-display text-lg text-foreground">Reject entry</CardTitle>
              <CardDescription>Choose the preset reason. A note is optional unless you pick Other.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <FormSelect
                label="Rejection reason"
                value={rejectionReason}
                onValueChange={setRejectionReason}
                options={[{ value: '', label: 'Choose a reason' }, ...REJECTION_REASONS]}
              />
              {needsPlayerChoice && (
                <FormSelect
                  label="Player who must fix a document"
                  value={documentPlayer}
                  onValueChange={setDocumentPlayer}
                  options={[{ value: '', label: 'Choose a player' }, ...entry.players.map(player => ({ value: player.id, label: player.name }))]}
                />
              )}
              {needsGuestChoice && (
                <FormSelect
                  label="Guest who must fix a document"
                  value={documentGuest}
                  onValueChange={setDocumentGuest}
                  options={[{ value: '', label: 'Choose a guest' }, ...(entry.guests ?? []).map(guest => ({ value: String(guest.index), label: guest.name }))]}
                />
              )}
              <textarea
                value={note}
                onChange={event => setNote(event.target.value)}
                placeholder={rejectionReason === 'other' ? 'Explain the rejection…' : 'Optional note to the player…'}
                maxLength={1000}
                className="min-h-24 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground shadow-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
              />
              <Button variant="destructive" disabled={Boolean(busy) || !lock.canEdit} onClick={() => decide('reject')}>
                <X size={15} /> {busy === 'reject' ? 'Rejecting…' : 'Reject entry'}
              </Button>
            </CardContent>
          </Card>
        </div>
      ) : entry.decision ? (
        <Card className="border-0 bg-card shadow-sm">
          <CardHeader>
            <CardTitle className="font-display text-lg text-foreground">Decision</CardTitle>
            <CardDescription>This entry is locked and can no longer be approved or rejected.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
            <div><p className="text-xs uppercase text-muted-foreground">Status</p><p className="capitalize text-foreground">{statusLabel(entry.status)}</p></div>
            <div><p className="text-xs uppercase text-muted-foreground">Decided by</p><p className="text-foreground">{entry.decision?.by?.name ?? '—'}</p></div>
            <div><p className="text-xs uppercase text-muted-foreground">Decided at</p><p className="text-foreground">{fmtDateTime(entry.decision?.at ?? entry.decidedAt)}</p></div>
            {entry.decision?.entryCode && (
              <div><p className="text-xs uppercase text-muted-foreground">Entry code</p><p className="font-mono text-foreground">{entry.decision.entryCode}</p></div>
            )}
            {entry.decision?.paymentDeadline && (
              <div><p className="text-xs uppercase text-muted-foreground">Payment deadline</p><p className="text-foreground">{fmt(entry.decision.paymentDeadline)}</p></div>
            )}
            {entry.decision?.reasonLabel && (
              <div><p className="text-xs uppercase text-muted-foreground">Reason</p><p className="text-foreground">{entry.decision.reasonLabel}</p></div>
            )}
            {entry.decision?.note && (
              <div className="sm:col-span-2 lg:col-span-3"><p className="text-xs uppercase text-muted-foreground">Note</p><p className="text-foreground">{entry.decision.note}</p></div>
            )}
          </CardContent>
        </Card>
      ) : null}

      {canCancel && (
        <Card className="border-0 bg-card shadow-sm">
          <CardHeader>
            <CardTitle className="font-display text-lg text-foreground">Cancel entry</CardTitle>
            <CardDescription>
              Allowed until the day before the tournament. Paid entries are refunded while the draw is open. Once the draw is locked there is no refund, and the entry's unplayed matches become walkovers.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <textarea
              value={cancelReason}
              onChange={event => setCancelReason(event.target.value)}
              placeholder="Reason sent to the players…"
              maxLength={500}
              className="min-h-20 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground shadow-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
            />
            <Button variant="destructive" disabled={Boolean(busy)} onClick={cancelEntry}>
              <X size={15} /> {busy === 'cancel' ? 'Cancelling…' : 'Cancel entry'}
            </Button>
          </CardContent>
        </Card>
      )}

      {entry.cancellation && (
        <Card className="border-0 bg-card shadow-sm">
          <CardHeader>
            <CardTitle className="font-display text-lg text-foreground">{entry.cancellation.byOrganizer ? 'Cancelled by organizer' : 'Cancelled by player'}</CardTitle>
            <CardDescription>
              {entry.cancellation.byOrganizer
                ? `The slot was released. ${entry.cancellation.refundStatus === 'refund_pending' ? 'A refund is pending in the refunds queue.' : 'No refund was queued.'}`
                : "The slot was released. Review the player's reason below."}
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3 text-sm sm:grid-cols-2">
            <div className="sm:col-span-2"><p className="text-xs uppercase text-muted-foreground">Reason</p><p className="text-foreground">{entry.cancellation.reason || '—'}</p></div>
            <div><p className="text-xs uppercase text-muted-foreground">Cancelled at</p><p className="text-foreground">{fmtDateTime(entry.cancellation.at)}</p></div>
          </CardContent>
        </Card>
      )}

      {!reviewing && !entry.decision && !entry.cancellation && (
        <Card className="border-0 bg-card shadow-sm">
          <CardHeader>
            <CardTitle className="font-display text-lg text-foreground">Locked</CardTitle>
            <CardDescription>
              This entry is {statusLabel(entry.status)} and cannot be approved or rejected again. No decision record is stored for it, so it has no entry code or payment deadline.
            </CardDescription>
          </CardHeader>
        </Card>
      )}
    </Page>
  );
}
