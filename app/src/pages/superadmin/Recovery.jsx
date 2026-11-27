import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { AlertTriangle, Check, Clock, FileText, Inbox, ShieldAlert } from 'lucide-react';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/Button';
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '../../components/ui/card';
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../components/ui/dialog';
import { FormSelect } from '../../components/ui/FormSelect';
import { Label } from '../../components/ui/label';
import { Textarea } from '../../components/ui/textarea';
import StatCard from '../../components/dashboard/StatCard';
import StatSkeleton from '../../components/dashboard/StatSkeleton';
import FilterChips from '../../components/shared/FilterChips';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import Pager from '../../components/shared/Pager';
import { adminRecoveryApi } from '../../lib/api';
import { DecisionChoice, Details, EmptyQueue, QueueSkeleton, ReviewStatus, formatDate, formatDateTime, humanize } from './ReviewParts';

const REASONS = [
  { value: 'identity_mismatch', label: 'Name and birthdate do not match any verified account' },
  { value: 'id_unclear', label: 'ID photo unclear or does not match the name' },
  { value: 'insufficient_evidence', label: 'Insufficient evidence to transfer the account' },
  { value: 'duplicate_request', label: 'Duplicate of an earlier request' },
  { value: 'other', label: 'Other' },
];
const TABS = ['pending', 'approved_hold', 'applied', 'declined', 'objected', 'all'];
const TAB_LABELS = { approved_hold: 'On hold' };
const STATS = [['pending', 'Pending review', Inbox, 'amber'], ['approved_hold', 'On 48-hour hold', Clock, 'blue'], ['objected', 'Objected', ShieldAlert, 'red']];
const PAGE_SIZE = 20;

function DocButton({ label, onOpen, viewing }) {
  return <Button type="button" variant="outline" size="xs" className="capitalize" disabled={viewing} onClick={onOpen}><FileText />{viewing ? 'Opening…' : label}</Button>;
}

const normalize = value => String(value ?? '').trim().replace(/\s+/g, ' ').toLowerCase();

// A hint only: the reviewer still decides from the documents, so a mismatch reads "Check", not "Wrong".
function MatchMark({ match }) {
  return match
    ? <span className="inline-flex items-center gap-1 text-[11px] font-medium text-brand-accent"><Check className="size-3.5" aria-hidden="true" />Match</span>
    : <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-700 dark:text-amber-300"><AlertTriangle className="size-3.5" aria-hidden="true" />Check</span>;
}

const COMPARE_GRID = 'grid grid-cols-[80px_minmax(0,1fr)_minmax(0,1fr)]';

function RecoveryCard({ item, viewing, onOpenNewId, onOpenOldDoc, onDecide }) {
  const old = item.oldAccount;
  const claimedName = `${item.firstName} ${item.lastName}`;
  const compare = old ? [
    ['Name', claimedName, old.name, normalize(claimedName) === normalize(old.name)],
    ['Birthdate', formatDate(item.birthdate), formatDate(old.birthdate), formatDate(item.birthdate) === formatDate(old.birthdate)],
    ['Email', item.requesterEmail, old.email],
  ] : [];
  return <Card size="sm" className={item.flagged ? 'ring-destructive/40' : ''}>
    <CardHeader>
      <CardTitle className="flex flex-wrap items-center gap-2">{claimedName}
        {item.flagged && <Badge variant="destructive"><ShieldAlert />Flagged</Badge>}
      </CardTitle>
      <CardDescription>Requested {formatDateTime(item.createdAt)}{old?.team ? ` · Team ${old.team}` : ''}</CardDescription>
      <CardAction><ReviewStatus status={item.status} /></CardAction>
    </CardHeader>
    <CardContent className="space-y-3">
      {old
        ? <div className="overflow-x-auto rounded-lg border border-border">
          <div className="min-w-[420px]">
            <div className={`${COMPARE_GRID} bg-muted/50 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground`}>
              <span className="px-3 py-2" />
              <span className="px-3 py-2">Requester claims</span>
              <span className="border-l border-border bg-brand-accent/5 px-3 py-2 text-brand-accent">Matched account</span>
            </div>
            {compare.map(([label, claimed, stored, match]) => <div key={label} className={`${COMPARE_GRID} border-t border-border text-sm`}>
              <span className="px-3 py-2 text-xs text-muted-foreground">{label}</span>
              <span className="break-all px-3 py-2 font-medium">{claimed || '—'}</span>
              <span className="flex flex-wrap items-center justify-between gap-x-2 border-l border-border bg-brand-accent/5 px-3 py-2"><span className="break-all font-medium">{stored || '—'}</span>{match !== undefined && <MatchMark match={match} />}</span>
            </div>)}
          </div>
        </div>
        : <div className="space-y-3">
          <Details items={[['Name', claimedName], ['Birthdate', formatDate(item.birthdate)], ['New email', <span key="email" className="break-all">{item.requesterEmail}</span>]]} />
          <p className="flex gap-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">
            <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />No verified account matches this name and birthdate, so this request can only be declined.
          </p>
        </div>}
      {item.note && <p className="rounded-lg bg-muted p-2.5 text-xs"><span className="font-semibold">Requester note:</span> {item.note}</p>}
      {item.holdUntil && item.status === 'approved_hold' && <p className="flex items-center gap-2 text-xs text-muted-foreground"><Clock className="size-3.5" aria-hidden="true" />Transfers after {formatDateTime(item.holdUntil)} unless the old address objects.</p>}
      {item.reasonLabel && <p className="rounded-lg bg-muted p-2.5 text-xs"><span className="font-semibold">Reason:</span> {item.reasonLabel}{item.decisionNote ? ` — ${item.decisionNote}` : ''}</p>}
    </CardContent>
    <CardFooter className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="flex flex-wrap items-center gap-1.5"><span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">New</span>
          <DocButton label="ID photo" viewing={viewing === `new-${item.id}`} onOpen={() => onOpenNewId(item)} />
        </div>
        {item.oldDocuments?.length > 0 && <div className="flex flex-wrap items-center gap-1.5"><span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Stored</span>
          {item.oldDocuments.map(doc => <DocButton key={doc.kind} label={humanize(doc.kind)} viewing={viewing === `old-${item.id}-${doc.kind}`} onOpen={() => onOpenOldDoc(item, doc.kind)} />)}
        </div>}
      </div>
      {item.status === 'pending' && <Button size="sm" onClick={() => onDecide(item)}>Review & decide</Button>}
    </CardFooter>
  </Card>;
}

function DecisionDialog({ item, onClose, onDecided }) {
  const canApprove = Boolean(item.oldAccount);
  const [decision, setDecision] = useState(canApprove ? 'approve' : 'decline');
  const [reason, setReason] = useState('identity_mismatch');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async event => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const extra = note.trim() ? { note: note.trim() } : {};
      await onDecided(item, decision === 'approve' ? { action: 'approve', ...extra } : { action: 'decline', reason, ...extra });
      onClose();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  };

  return <Dialog open onOpenChange={open => { if (!open && !busy) onClose(); }}>
    <DialogContent className="max-w-lg">
      <form onSubmit={submit} noValidate>
        <DialogHeader>
          <DialogTitle>Decide recovery request</DialogTitle>
          <DialogDescription>{item.firstName} {item.lastName} · {item.requesterEmail}</DialogDescription>
        </DialogHeader>
        <DialogBody className="space-y-4">
          <DecisionChoice value={decision} onChange={setDecision} options={[
            { value: 'approve', label: 'Approve', hint: canApprove ? '48-hour hold, old address notified' : 'No matching account', disabled: !canApprove },
            { value: 'decline', label: 'Decline', hint: 'Requester is told the reason', tone: 'danger' },
          ]} />
          {decision === 'approve'
            ? <p className="rounded-lg bg-muted p-2.5 text-xs text-muted-foreground">After 48 hours, {item.oldAccount.email} moves to {item.requesterEmail}. The old address gets a one-time link to object before then.</p>
            : <div className="grid gap-1.5">
              <Label>Reason</Label>
              <FormSelect label="Reason" value={reason} onValueChange={setReason} options={REASONS} />
            </div>}
          <div className="grid gap-1.5">
            <Label htmlFor="recovery-note">Note <span className="font-normal text-muted-foreground">(optional)</span></Label>
            <Textarea id="recovery-note" value={note} onChange={event => setNote(event.target.value)} placeholder="Anything worth recording" maxLength={1000} className="min-h-20" />
          </div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        </DialogBody>
        <DialogFooter>
          <Button type="button" variant="outline" size="sm" disabled={busy} onClick={onClose}>Cancel</Button>
          <Button type="submit" size="sm" variant={decision === 'decline' ? 'destructive' : 'default'} disabled={busy}>
            {busy ? 'Saving…' : decision === 'decline' ? 'Decline request' : 'Approve with hold'}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>;
}

export default function RecoveryPage() {
  const [tab, setTab] = useState('pending');
  const [rows, setRows] = useState([]);
  const [meta, setMeta] = useState({ page: 1, total: 0 });
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState(null);
  const [viewing, setViewing] = useState('');
  const [counts, setCounts] = useState(null);

  // shortcut: one limit=1 queue request per stat card, upgrade to a counts endpoint if more stats are added.
  const loadCounts = () => Promise.all(STATS.map(([status]) => adminRecoveryApi.queue({ status, limit: 1 }).then(result => [status, result.meta?.total ?? 0])))
    .then(entries => setCounts(Object.fromEntries(entries)))
    .catch(() => setCounts({}));
  useEffect(() => { loadCounts(); }, []);

  const load = () => {
    adminRecoveryApi.queue({ status: tab, page, limit: PAGE_SIZE })
      .then(result => { setRows(result.data ?? []); setMeta(result.meta ?? { page, total: 0 }); setError(''); })
      .catch(failure => setError(failure.message))
      .finally(() => setLoading(false));
  };
  useEffect(() => {
    let active = true;
    adminRecoveryApi.queue({ status: tab, page, limit: PAGE_SIZE })
      .then(result => { if (!active) return; setRows(result.data ?? []); setMeta(result.meta ?? { page, total: 0 }); setError(''); })
      .catch(failure => { if (active) setError(failure.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [tab, page]);

  const openDoc = async (key, fetchUrl) => {
    setViewing(key);
    try {
      const { data } = await fetchUrl();
      window.open(data.url, '_blank', 'noopener');
    } catch (failure) {
      toast.error(failure.message);
    } finally {
      setViewing('');
    }
  };

  const decide = async (item, body) => {
    await adminRecoveryApi.decide(item.id, body);
    toast.success(body.action === 'approve' ? 'Recovery approved with a 48-hour hold. The old address was notified.' : 'Recovery declined.');
    setLoading(true);
    load();
    loadCounts();
  };

  const pages = Math.max(1, Math.ceil((meta.total ?? 0) / PAGE_SIZE));
  const tabLabel = value => TAB_LABELS[value] ?? humanize(value);
  return (
    <Page>
      <PageHeader title="Account recovery" description="Compare the requester's new ID with the matched account's stored documents. Approved transfers wait 48 hours so the old owner can object." />
      <div className="grid gap-4 sm:grid-cols-3">
        {STATS.map(([status, title, icon, accent]) => counts
          ? <StatCard key={status} title={title} value={(counts[status] ?? 0).toLocaleString()} icon={icon} accent={accent} />
          : <StatSkeleton key={status} title={title} icon={icon} />)}
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Card>
        <CardHeader className="border-b">
          <CardTitle className="flex items-center gap-2">{tabLabel(tab)} requests <Badge variant="secondary" className="tabular-nums">{meta.total ?? 0}</Badge></CardTitle>
          <CardDescription>Oldest first, so the longest wait is reviewed next.</CardDescription>
          <div className="col-span-full pt-2"><FilterChips options={TABS.map(tabLabel)} active={TABS.indexOf(tab)} onChange={index => { setLoading(true); setTab(TABS[index]); setPage(1); }} /></div>
        </CardHeader>
        <CardContent className="space-y-3 pt-4">
          <p className="flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">
            <ShieldAlert className="size-4 shrink-0" aria-hidden="true" />Never reveal the matched account's details to the requester.
          </p>
          {loading ? <QueueSkeleton label="Loading recovery requests" />
            : rows.length === 0 ? <EmptyQueue>{tab === 'pending' ? 'All caught up — no recovery requests waiting.' : 'No requests here.'}</EmptyQueue>
              : <div className="grid gap-3">{rows.map(item => <RecoveryCard key={item.id} item={item} viewing={viewing}
                onOpenNewId={entry => openDoc(`new-${entry.id}`, () => adminRecoveryApi.idUrl(entry.id))}
                onOpenOldDoc={(entry, kind) => openDoc(`old-${entry.id}-${kind}`, () => adminRecoveryApi.oldDocUrl(entry.id, kind))}
                onDecide={setSelected} />)}</div>}
          {pages > 1 && <Pager page={(meta.page ?? page) - 1} pageCount={pages} label={`Page ${meta.page ?? page} of ${pages}`} name="recovery page" onPrev={() => setPage(current => Math.max(1, current - 1))} onNext={() => setPage(current => current + 1)} />}
        </CardContent>
      </Card>
      {/* key remounts the dialog so each request starts with a fresh decision */}
      {selected && <DecisionDialog key={selected.id} item={selected} onClose={() => setSelected(null)} onDecided={decide} />}
    </Page>
  );
}
