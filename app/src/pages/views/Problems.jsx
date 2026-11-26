import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { CircleAlert, Clock3, ShieldCheck } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/badge';
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '../../components/ui/card';
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../components/ui/dialog';
import { Label } from '../../components/ui/label';
import { Textarea } from '../../components/ui/textarea';
import Pager from '../../components/shared/Pager';
import SearchInput from '../../components/shared/SearchInput';
import { Skeleton } from '../../components/ui/skeleton';
import { FormSelect } from '../../components/ui/FormSelect';
import StatCard from '../../components/dashboard/StatCard';
import StatSkeleton from '../../components/dashboard/StatSkeleton';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import StatusPill from '../../components/shared/StatusPill';
import { problemApi } from '../../lib/api';
import { useEditLock } from '../../hooks/use-edit-lock';
import EditLockNotice from '../../components/shared/EditLockNotice';

const openStatuses = ['pending', 'open', 'in_progress'];
const decisions = {
  refund: [{ value: 'approved', label: 'Approve refund' }, { value: 'rejected', label: 'Reject refund' }],
  issue: [{ value: 'in_progress', label: 'In progress' }, { value: 'resolved', label: 'Resolved' }, { value: 'closed', label: 'Closed' }],
};

const problemLabel = item => item.kind === 'refund' ? 'Refund request' : item.category === 'system' ? 'System problem' : 'Facility problem';

/** Problems queue: superadmins see system reports; staff see facility reports and booking refunds (the API scopes it). */
export default function ProblemsPage() {
  const [cases, setCases] = useState([]);
  const [selected, setSelected] = useState(null);
  const lock = useEditLock(selected?.kind, selected?._id);
  const [decision, setDecision] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState(false);
  const PAGE_SIZE = 8;
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    problemApi.list().then(({ data }) => { if (active) setCases(data); })
      .catch(failure => { if (active) setError(failure.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const visibleCases = cases.filter(item => {
    const matchType = filter === 'all' || (filter === 'open' ? openStatuses.includes(item.status) : item.kind === filter);
    const text = `${item.title ?? ''} ${item.reason ?? ''} ${item.description ?? ''} ${item.status} ${item.kind} ${item.bookingId ?? ''}`.toLowerCase();
    return matchType && text.includes(query.trim().toLowerCase());
  });
  const pageCount = Math.max(1, Math.ceil(visibleCases.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount - 1);
  const shownCases = visibleCases.slice(safePage * PAGE_SIZE, safePage * PAGE_SIZE + PAGE_SIZE);
  const openCase = item => {
    setSelected(item);
    setDecision(decisions[item.kind][0].value);
    setReason(''); setError('');
  };
  const decide = async event => {
    event.preventDefault();
    setBusy(true);
    try {
      await problemApi.decide(selected.kind, selected._id, { status: decision, reason: reason.trim() });
      setSelected(null);
      setError('');
      toast.success('Decision recorded and requester notified.');
      problemApi.list().then(({ data }) => setCases(data))
        .catch(failure => setError(`Decision saved, but case list could not refresh: ${failure.message}`));
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  };

  return <Page>
    <PageHeader title="Problems" description="Review reported problems, then record decisions." />
    <div className="grid gap-4 sm:grid-cols-3">
      {loading ? [["Cases shown", CircleAlert], ["Awaiting action", Clock3], ["Closed / decided", ShieldCheck]].map(([title, icon]) => <StatSkeleton key={title} title={title} icon={icon} />) : <>
      <StatCard title="Cases shown" value={cases.length} icon={CircleAlert} accent="blue" />
      <StatCard title="Awaiting action" value={cases.filter(item => openStatuses.includes(item.status)).length} icon={Clock3} accent="amber" />
      <StatCard title="Closed / decided" value={cases.filter(item => !openStatuses.includes(item.status)).length} icon={ShieldCheck} accent="green" />
      </>}
    </div>
    {error && !selected && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <Card>
      <CardHeader>
        <CardTitle>Case queue</CardTitle>
        <CardDescription className="flex flex-wrap items-center gap-2">Reported problems, newest first. <Badge variant="secondary" className="tabular-nums">{visibleCases.length} of {cases.length} cases</Badge></CardDescription>
        <CardAction><Pager page={safePage} pageCount={pageCount} label={`Page ${safePage + 1} of ${pageCount}`} name="cases page" onPrev={() => setPage(current => Math.max(0, current - 1))} onNext={() => setPage(current => Math.min(pageCount - 1, current + 1))} /></CardAction>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <SearchInput label="Search cases" placeholder="Search cases" type="search" value={query} onChange={event => { setQuery(event.target.value); setPage(0); }} className="flex-1 basis-48 sm:max-w-xs" />
          <div className="w-44 sm:ml-auto"><FormSelect label="Filter cases" value={filter} onValueChange={value => { setFilter(value); setPage(0); }} options={[{ value: 'all', label: 'All cases' }, { value: 'open', label: 'Awaiting action' }, ...(cases.some(item => item.kind === 'refund') ? [{ value: 'refund', label: 'Refund requests' }] : []), { value: 'issue', label: 'Reported problems' }]} /></div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{loading ? <div role="status" aria-label="Loading cases" className="contents">{Array.from({ length: 4 }, (_, index) => <Card key={index} size="sm" aria-hidden="true"><CardContent className="space-y-3"><Skeleton className="h-3 w-24" /><Skeleton className="h-5 w-3/5" /><Skeleton className="h-3 w-full" /><Skeleton className="h-3 w-4/5" /></CardContent></Card>)}</div> : shownCases.map(item => <Card key={`${item.kind}-${item._id}`} size="sm" className="min-w-0 transition-shadow hover:ring-brand-accent/40">
          <CardHeader>
            <CardDescription className="text-xs font-semibold uppercase tracking-wide">{problemLabel(item)}</CardDescription>
            <CardTitle className="break-words font-display text-lg">{item.kind === 'refund' ? `Booking ${item.bookingId}` : item.title}</CardTitle>
            <CardAction><StatusPill tone={['resolved', 'approved', 'processed'].includes(item.status) ? 'success' : 'warning'}>{item.status.replaceAll('_', ' ')}</StatusPill></CardAction>
          </CardHeader>
          <CardContent className="flex-1"><p className="line-clamp-3 text-sm leading-relaxed text-muted-foreground">{item.reason ?? item.description ?? 'No description provided.'}</p></CardContent>
          <CardFooter className="min-h-12 justify-between gap-3 py-2 text-xs text-muted-foreground">
            <span className="break-all">{item.kind === 'refund' ? `PHP ${Number(item.amount ?? 0).toLocaleString()}` : `Priority: ${item.priority ?? 'Not set'}`}</span>
            {openStatuses.includes(item.status) && <Button variant="outline" size="sm" className="hover:border-brand-accent/60 hover:text-brand-accent" onClick={() => openCase(item)}>Review case</Button>}
          </CardFooter>
        </Card>)}</div>
        {!loading && visibleCases.length === 0 && !error && <p className="py-8 text-center text-sm text-muted-foreground">{cases.length === 0 ? 'No reported problems.' : 'No cases match these filters.'}</p>}
      </CardContent>
    </Card>
    <Dialog open={Boolean(selected)} onOpenChange={open => { if (!open && !busy) setSelected(null); }}>
      <DialogContent className="max-w-xl">
        {selected && <form onSubmit={decide} noValidate>
          <DialogHeader>
            <DialogTitle>Review {problemLabel(selected).toLowerCase()}</DialogTitle>
            <DialogDescription>Your decision and reason will be shared with the requester.</DialogDescription>
          </DialogHeader>
          <DialogBody>
            <EditLockNotice lock={lock} />
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            <div className="rounded-xl bg-muted/50 p-4 text-sm"><p className="font-semibold">{selected.kind === 'refund' ? `Booking ${selected.bookingId}` : selected.title}</p><p className="mt-2 whitespace-pre-wrap text-muted-foreground">{selected.reason ?? selected.description}</p></div>
            <div className="grid gap-2"><Label>Decision</Label><FormSelect label="Case decision" value={decision} onValueChange={setDecision} options={decisions[selected.kind]} /></div>
            <div className="grid gap-2"><Label htmlFor="problem-reason">Reason (sent to requester)</Label><Textarea id="problem-reason" required minLength={5} maxLength={1000} value={reason} onChange={event => setReason(event.target.value)} placeholder="Explain your decision" /></div>
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={() => setSelected(null)}>Cancel</Button>
            <Button type="submit" disabled={busy || !lock.canEdit || reason.trim().length < 5}>{busy ? 'Recording…' : 'Record decision'}</Button>
          </DialogFooter>
        </form>}
      </DialogContent>
    </Dialog>
  </Page>;
}
