import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { AlertTriangle, ArrowRight, Clock3, FileText, PenLine, ShieldCheck } from 'lucide-react';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/Button';
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../components/ui/dialog';
import { FormSelect } from '../../components/ui/FormSelect';
import { Label } from '../../components/ui/label';
import { Textarea } from '../../components/ui/textarea';
import StatCard from '../../components/dashboard/StatCard';
import StatSkeleton from '../../components/dashboard/StatSkeleton';
import InitialsAvatar from '../../components/profile/InitialsAvatar';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import Pager from '../../components/shared/Pager';
import SearchInput from '../../components/shared/SearchInput';
import { adminVerificationApi } from '../../lib/api';
import { DecisionChoice, Details, EmptyQueue, QueueSkeleton, ReviewStatus, formatDate, formatDateTime, humanize, timeAgo } from '../superadmin/ReviewParts';

// Mirrors VERIFICATION_REJECTION_REASONS / CHANGE_DECISION_REASONS in server/src/services/verification.js.
const REJECTION_REASONS = [
  { value: 'id_unclear', label: 'ID unclear or not matching the name' },
  { value: 'birth_certificate_issue', label: 'Birth certificate missing or not matching' },
  { value: 'guardian_id_missing', label: 'Guardian ID missing' },
  { value: 'incomplete_information', label: 'Incomplete information' },
  { value: 'possible_duplicate', label: 'Possible duplicate' },
  { value: 'other', label: 'Other' },
];
const CHANGE_REJECTION_REASONS = [
  ...REJECTION_REASONS.slice(0, -1),
  { value: 'duplicate_identity', label: 'Another verified player already has this name and birthdate' },
  REJECTION_REASONS.at(-1),
];
const VERIFICATION_FILTERS = [
  { value: 'pending', label: 'Pending' }, { value: 'verified', label: 'Verified' },
  { value: 'rejected', label: 'Rejected' }, { value: 'all', label: 'All' },
];
const CHANGE_FILTERS = [
  { value: 'pending', label: 'Pending' }, { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' }, { value: 'all', label: 'All' },
];
const PAGE_SIZE = 8;
const pageCount = meta => Math.max(1, Math.ceil((meta.total ?? 0) / PAGE_SIZE));
const filterLabel = (filters, value) => filters.find(item => item.value === value)?.label ?? value;
const matches = (query, ...fields) => fields.join(' ').toLowerCase().includes(query.trim().toLowerCase());
const fullName = person => [person?.firstName, person?.lastName].filter(Boolean).join(' ');

/** Document buttons. Rows load the list on click; the review dialog loads it straight away. */
function DocLinks({ id, autoLoad = false }) {
  const [docs, setDocs] = useState(null);
  const [loading, setLoading] = useState(autoLoad);
  const [opening, setOpening] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const { data } = await adminVerificationApi.documents(id);
      setDocs(data ?? []);
    } catch (failure) {
      toast.error(failure.message);
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    if (!autoLoad) return undefined;
    let active = true;
    adminVerificationApi.documents(id)
      .then(({ data }) => { if (active) setDocs(data ?? []); })
      .catch(failure => toast.error(failure.message))
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [autoLoad, id]);

  const view = async kind => {
    setOpening(kind);
    try {
      const { data } = await adminVerificationApi.documentUrl(id, kind);
      window.open(`/api${data.url.split('/api')[1]}`, '_blank', 'noopener');
    } catch (failure) {
      toast.error(failure.message);
    } finally {
      setOpening('');
    }
  };

  if (!docs) return <Button type="button" variant="outline" size="xs" disabled={loading} onClick={load}><FileText />{loading ? 'Loading…' : 'Documents'}</Button>;
  if (!docs.length) return <span className="text-xs text-muted-foreground">No documents uploaded.</span>;
  return <div className="flex flex-wrap gap-1.5">
    {docs.map(doc => <Button key={doc.id ?? doc.kind} type="button" variant="outline" size="xs" className="capitalize" disabled={opening === doc.kind} onClick={() => view(doc.kind)}>
      <FileText />{opening === doc.kind ? 'Opening…' : humanize(doc.kind)}
    </Button>)}
  </div>;
}

function DecisionDialog({ item, title, reasons, docsId, children, onClose, onDecided }) {
  const [action, setAction] = useState('approve');
  const [reason, setReason] = useState(reasons[0].value);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async event => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await onDecided(item, { action, reason: action === 'reject' ? reason : undefined, note: note.trim() });
      onClose();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={open => { if (!open && !busy) onClose(); }}>
      <DialogContent className="max-w-xl">
        <form onSubmit={submit} noValidate>
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription className="break-all">{item.name} · {item.email}</DialogDescription>
          </DialogHeader>
          <DialogBody className="space-y-4">
            {children}
            <div className="grid gap-1.5">
              <p className="text-xs font-medium text-muted-foreground">Documents</p>
              <DocLinks id={docsId} autoLoad />
            </div>
            <DecisionChoice value={action} onChange={setAction} options={[
              { value: 'approve', label: 'Approve', hint: 'Documents match the details' },
              { value: 'reject', label: 'Reject', hint: 'Player is told the reason', tone: 'danger' },
            ]} />
            {action === 'reject' && <div className="grid gap-1.5">
              <Label>Reason</Label>
              <FormSelect label="Reason" value={reason} onValueChange={setReason} options={reasons} />
            </div>}
            <div className="grid gap-1.5">
              <Label htmlFor="decision-note">Note <span className="font-normal text-muted-foreground">(optional)</span></Label>
              <Textarea id="decision-note" value={note} onChange={event => setNote(event.target.value)} placeholder={action === 'reject' ? 'Tell the player what to fix' : 'Anything worth recording'} maxLength={1000} className="min-h-20" />
            </div>
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="outline" size="sm" disabled={busy} onClick={onClose}>Cancel</Button>
            <Button type="submit" size="sm" variant={action === 'reject' ? 'destructive' : 'default'} disabled={busy}>
              {busy ? 'Saving…' : action === 'reject' ? 'Reject request' : 'Approve request'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function QueueRow({ name, idBadge, status, overdue, meta, children, actions }) {
  return <li className={`rounded-xl border p-3 transition-colors hover:border-brand-accent/40 ${overdue ? 'border-destructive/40' : 'border-border'}`}>
    <div className="flex items-start gap-3">
      <InitialsAvatar name={name} className="size-9 text-xs" />
      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <p className="truncate font-semibold text-foreground">{name}</p>
          {idBadge && <Badge variant="secondary" className="font-mono text-[10px]">{idBadge}</Badge>}
          <span className="ml-auto flex items-center gap-1.5"><ReviewStatus status={status} />{overdue && <Badge variant="destructive">Overdue</Badge>}</span>
        </div>
        <p className="break-words text-xs text-muted-foreground">{meta.filter(Boolean).join(' · ')}</p>
        {children}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">{actions}</div>
      </div>
    </div>
  </li>;
}

function Notice({ children }) {
  return <p className="flex gap-1.5 rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">
    <AlertTriangle className="mt-px size-3.5 shrink-0" aria-hidden="true" />{children}
  </p>;
}

function DecisionNote({ label, note }) {
  if (!label && !note) return null;
  return <p className="rounded-lg bg-muted px-2.5 py-1.5 text-xs"><span className="font-semibold">{label ? 'Reason:' : 'Note:'}</span> {[label, note].filter(Boolean).join(' — ')}</p>;
}

function QueueCard({ title, count, description, filter, filters, onFilter, query, onQuery, searchLabel, meta, page, onPage, loading, empty, children }) {
  const pages = pageCount(meta);
  return <Card className="min-w-0">
    <CardHeader className="gap-3">
      <CardTitle className="flex items-baseline gap-2">{title} <span className="font-display text-base font-medium tabular-nums text-muted-foreground">{count}</span></CardTitle>
      <CardDescription>{description}</CardDescription>
      <CardAction><Pager page={page - 1} pageCount={pages} label={`Page ${page} of ${pages}`} name={`${title} page`} onPrev={() => onPage(Math.max(1, page - 1))} onNext={() => onPage(Math.min(pages, page + 1))} /></CardAction>
      <div className="col-span-full flex flex-wrap items-center gap-2">
        <SearchInput label={searchLabel} placeholder="Search this page" type="search" value={query} onChange={event => onQuery(event.target.value)} className="min-w-0 flex-1 basis-48" />
        <div className="w-full sm:w-36"><FormSelect label={`Filter ${title.toLowerCase()} by status`} value={filter} onValueChange={onFilter} options={filters} /></div>
      </div>
    </CardHeader>
    <CardContent className="max-h-[640px] overflow-y-auto">
      {loading ? <QueueSkeleton label={`Loading ${title.toLowerCase()}`} /> : children.length ? <ul className="space-y-2">{children}</ul> : <EmptyQueue>{empty}</EmptyQueue>}
    </CardContent>
  </Card>;
}

export default function VerificationsPage() {
  const [tab, setTab] = useState('verified');
  const [rows, setRows] = useState([]);
  const [meta, setMeta] = useState({ page: 1, total: 0 });
  const [page, setPage] = useState(1);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState(null);
  const [changeTab, setChangeTab] = useState('approved');
  const [changes, setChanges] = useState([]);
  const [changeMeta, setChangeMeta] = useState({ page: 1, total: 0 });
  const [changePage, setChangePage] = useState(1);
  const [changeQuery, setChangeQuery] = useState('');
  const [changesLoading, setChangesLoading] = useState(true);
  const [selectedChange, setSelectedChange] = useState(null);
  // Open on decided requests; only the first empty load falls back to pending. Any manual filter change turns this off.
  const autoPick = useRef({ queue: true, changes: true });

  const load = () => {
    adminVerificationApi.queue({ status: tab, page, limit: PAGE_SIZE })
      .then(result => { setRows(result.data ?? []); setMeta(result.meta ?? { page, total: 0 }); setError(''); })
      .catch(failure => setError(failure.message))
      .finally(() => setLoading(false));
  };
  useEffect(() => {
    let active = true;
    adminVerificationApi.queue({ status: tab, page, limit: PAGE_SIZE })
      .then(result => {
        if (!active) return;
        const fallBack = autoPick.current.queue && tab !== 'pending' && !result.meta?.total;
        autoPick.current.queue = false;
        if (fallBack) { active = false; setTab('pending'); return; }
        setRows(result.data ?? []); setMeta(result.meta ?? { page, total: 0 }); setError(''); setLoading(false);
      })
      .catch(failure => { if (active) { setError(failure.message); setLoading(false); } });
    return () => { active = false; };
  }, [tab, page]);

  const loadChanges = (status, pageNumber) => adminVerificationApi.changeRequests({ status, page: pageNumber, limit: PAGE_SIZE })
    .then(result => {
      const fallBack = autoPick.current.changes && status !== 'pending' && !result.meta?.total;
      autoPick.current.changes = false;
      if (fallBack) { setChangeTab('pending'); return; }
      setChanges(result.data ?? []); setChangeMeta(result.meta ?? { page: pageNumber, total: 0 }); setChangesLoading(false);
    })
    .catch(failure => { setError(failure.message); setChangesLoading(false); });
  useEffect(() => { loadChanges(changeTab, changePage); }, [changeTab, changePage]);

  const decide = async (item, body) => {
    await adminVerificationApi.decide(item.id, body);
    toast.success(body.action === 'approve' ? `${item.name} verified.` : `${item.name} rejected.`);
    setLoading(true);
    load();
  };

  const decideChange = async (item, body) => {
    await adminVerificationApi.decideChange(item.id, body);
    toast.success(body.action === 'approve' ? 'Change approved.' : 'Change rejected.');
    setChangePage(1);
    loadChanges(changeTab, 1);
  };

  const shownRows = rows.filter(item => matches(query, item.name, item.email, item.tournamentPlayerId, item.team));
  const shownChanges = changes.filter(item => matches(changeQuery, fullName(item.current), fullName({ firstName: item.requestedFirstName, lastName: item.requestedLastName }), item.email, item.current?.tournamentPlayerId));
  const statsLoading = loading || changesLoading;

  return (
    <Page>
      <PageHeader title="Tournament verification" description="Check each player's documents against their details. Oldest first; aim to decide within 24 hours." />
      <div className="grid gap-4 sm:grid-cols-3">
        {statsLoading ? [['Verifications', ShieldCheck], ['Overdue', Clock3], ['Change requests', PenLine]].map(([title, icon]) => <StatSkeleton key={title} title={title} icon={icon} />) : <>
          <StatCard title={`${filterLabel(VERIFICATION_FILTERS, tab)} verifications`} value={meta.total ?? 0} icon={ShieldCheck} accent="green" trendLabel="matching the filter" />
          <StatCard title="Overdue" value={meta.overdueCount ?? 0} icon={Clock3} accent={meta.overdueCount ? 'red' : 'amber'} trendLabel="waiting over 24 hours, this page" />
          <StatCard title={`${filterLabel(CHANGE_FILTERS, changeTab)} change requests`} value={changeMeta.total ?? 0} icon={PenLine} accent="blue" trendLabel="name or sex changes" />
        </>}
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="grid items-start gap-4 xl:grid-cols-2">
        <QueueCard title="Verification queue" count={meta.total ?? 0} description="Oldest first. Overdue requests are outlined in red."
          filter={tab} filters={VERIFICATION_FILTERS} onFilter={value => { autoPick.current.queue = false; setLoading(true); setTab(value); setPage(1); }}
          query={query} onQuery={setQuery} searchLabel="Search verification requests" meta={meta} page={meta.page ?? page} onPage={next => { setLoading(true); setPage(next); }}
          loading={loading} empty={query ? 'No requests on this page match the search.' : tab === 'pending' ? 'All caught up — no verifications waiting.' : 'No requests here.'}>
          {shownRows.map(item => <QueueRow key={item.id} name={item.name} idBadge={item.tournamentPlayerId} status={item.status} overdue={item.overdue}
            meta={[item.email, item.team, item.submittedAt && `submitted ${timeAgo(item.submittedAt)}`]}
            actions={<><DocLinks id={item.id} />{item.status === 'pending' && <Button size="xs" onClick={() => setSelected(item)}>Review</Button>}</>}>
            {item.pendingCollisions?.length > 0 && <Notice>Possible duplicate of {item.pendingCollisions.map(entry => entry.name).join(', ')} (also pending).</Notice>}
            <DecisionNote label={item.reasonLabel} note={item.note} />
          </QueueRow>)}
        </QueueCard>
        <QueueCard title="Name / sex changes" count={changeMeta.total ?? 0} description="Verified players asking to change their name or sex."
          filter={changeTab} filters={CHANGE_FILTERS} onFilter={value => { autoPick.current.changes = false; setChangesLoading(true); setChangeTab(value); setChangePage(1); }}
          query={changeQuery} onQuery={setChangeQuery} searchLabel="Search change requests" meta={changeMeta} page={changeMeta.page ?? changePage} onPage={next => { setChangesLoading(true); setChangePage(next); }}
          loading={changesLoading} empty={changeQuery ? 'No requests on this page match the search.' : 'No change requests here.'}>
          {shownChanges.map(item => {
            const requested = fullName({ firstName: item.requestedFirstName, lastName: item.requestedLastName });
            return <QueueRow key={item.id} name={fullName(item.current) || item.email} idBadge={item.current?.tournamentPlayerId} status={item.status} overdue={item.overdue}
              meta={[item.email, item.createdAt && `requested ${timeAgo(item.createdAt)}`]}
              actions={<><DocLinks id={item.userId} />{item.status === 'pending' && <Button size="xs" onClick={() => setSelectedChange({ ...item, name: fullName(item.current) })}>Review</Button>}</>}>
              <p className="flex flex-wrap items-center gap-1.5 text-sm">
                <span className="text-muted-foreground line-through decoration-muted-foreground/50">{fullName(item.current)}</span>
                <ArrowRight className="size-3.5 text-muted-foreground" aria-label="changes to" />
                <span className="font-medium">{requested}</span>
                {item.requestedSex && item.requestedSex !== item.current?.sex && <Badge variant="outline" className="capitalize">Sex: {item.requestedSex}</Badge>}
              </p>
              <div className="flex flex-wrap items-start gap-1.5 text-xs">
                <Badge variant="secondary" className="capitalize">{humanize(item.reason)}</Badge>
                {item.explanation && <p className="line-clamp-2 min-w-0 flex-1 text-muted-foreground">{item.explanation}</p>}
              </div>
              <DecisionNote label={item.decisionReason && filterLabel(CHANGE_REJECTION_REASONS, item.decisionReason)} note={item.decisionNote} />
            </QueueRow>;
          })}
        </QueueCard>
      </div>
      {/* key remounts the dialog so each request starts with a fresh decision */}
      {selected && <DecisionDialog key={selected.id} item={selected} title="Review verification" reasons={REJECTION_REASONS} docsId={selected.id} onClose={() => setSelected(null)} onDecided={decide}>
        <Details items={[['Birthdate', `${formatDate(selected.birthdate)}${selected.age != null ? ` (age ${selected.age})` : ''}`], ['Sex', <span key="sex" className="capitalize">{selected.sex}</span>], ['Phone', selected.phone], ['Team', selected.team], ['Submitted', formatDateTime(selected.submittedAt)], ['Address', selected.address]]} />
        {selected.pendingCollisions?.length > 0 && <Notice>Possible duplicate of {selected.pendingCollisions.map(entry => entry.name).join(', ')} (also pending).</Notice>}
      </DecisionDialog>}
      {selectedChange && <DecisionDialog key={selectedChange.id} item={selectedChange} title="Review name / sex change" reasons={CHANGE_REJECTION_REASONS} docsId={selectedChange.userId} onClose={() => setSelectedChange(null)} onDecided={decideChange}>
        <div className="grid gap-2 sm:grid-cols-2">
          <div className="rounded-lg border border-border p-2.5 text-sm"><p className="text-xs text-muted-foreground">Current</p><p className="font-medium">{fullName(selectedChange.current)}</p><p className="text-xs capitalize text-muted-foreground">{selectedChange.current?.sex}</p></div>
          <div className="rounded-lg border border-primary/40 bg-primary/5 p-2.5 text-sm"><p className="text-xs text-muted-foreground">Requested</p><p className="font-medium">{fullName({ firstName: selectedChange.requestedFirstName, lastName: selectedChange.requestedLastName })}</p><p className="text-xs capitalize text-muted-foreground">{selectedChange.requestedSex ?? selectedChange.current?.sex}</p></div>
        </div>
        <Details items={[['Reason', <span key="reason" className="capitalize">{humanize(selectedChange.reason)}</span>], ['Birthdate', formatDate(selectedChange.current?.birthdate)], ['Explanation', selectedChange.explanation]]} />
      </DecisionDialog>}
    </Page>
  );
}
