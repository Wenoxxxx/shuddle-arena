import { useEffect, useState } from 'react';
import { CircleAlert, Clock3, Search, ShieldCheck } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/card';
import { Skeleton } from '../../components/ui/skeleton';
import { FormSelect } from '../../components/ui/FormSelect';
import StatCard from '../../components/dashboard/StatCard';
import StatSkeleton from '../../components/dashboard/StatSkeleton';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import StatusPill from '../../components/shared/StatusPill';
import { adminApi } from '../../lib/api';

const openStatuses = ['pending', 'open', 'in_progress'];
const decisions = {
  refund: [{ value: 'approved', label: 'Approve refund' }, { value: 'rejected', label: 'Reject refund' }],
  issue: [{ value: 'in_progress', label: 'In progress' }, { value: 'resolved', label: 'Resolved' }, { value: 'closed', label: 'Closed' }],
};

export default function DisputesPage() {
  const [cases, setCases] = useState([]);
  const [selected, setSelected] = useState(null);
  const [decision, setDecision] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState(false);
  const PAGE_SIZE = 8;
  const [loading, setLoading] = useState(true);
  const [dialogNode, setDialogNode] = useState(null);

  useEffect(() => {
    let active = true;
    adminApi.disputes().then(({ data }) => { if (active) setCases(data); })
      .catch(failure => { if (active) setError(failure.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    if (!dialogNode) return;
    if (selected && !dialogNode.open) dialogNode.showModal();
    if (!selected && dialogNode.open) dialogNode.close();
  }, [selected, dialogNode]);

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
    setReason(''); setError(''); setMessage('');
  };
  const decide = async event => {
    event.preventDefault();
    setBusy(true);
    try {
      await adminApi.decideDispute(selected.kind, selected._id, { status: decision, reason: reason.trim() });
      setSelected(null);
      setError('');
      setMessage('Decision recorded and requester notified.');
      adminApi.disputes().then(({ data }) => setCases(data))
        .catch(failure => setError(`Decision saved, but case list could not refresh: ${failure.message}`));
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  };

  return <Page>
    <PageHeader title="Disputes" description="Review arena issues and refund requests, then record decisions." />
    <div className="grid gap-4 sm:grid-cols-3">
      {loading ? [["Cases shown", CircleAlert], ["Awaiting action", Clock3], ["Closed / decided", ShieldCheck]].map(([title, icon]) => <StatSkeleton key={title} title={title} icon={icon} />) : <>
      <StatCard title="Cases shown" value={cases.length} icon={CircleAlert} accent="blue" />
      <StatCard title="Awaiting action" value={cases.filter(item => openStatuses.includes(item.status)).length} icon={Clock3} accent="amber" />
      <StatCard title="Closed / decided" value={cases.filter(item => !openStatuses.includes(item.status)).length} icon={ShieldCheck} accent="green" />
      </>}
    </div>
    {error && !selected && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {message && <p role="status" className="rounded-xl border border-brand-accent/20 bg-brand-accent/5 p-3 text-sm">{message}</p>}
    <Card>
      <CardHeader className="flex-col items-stretch gap-3 pb-4"><div><CardTitle >Case queue</CardTitle><p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-1 text-xs font-medium tabular-nums text-muted-foreground"><span className="size-1.5 rounded-full bg-muted-foreground/50" aria-hidden="true" />{visibleCases.length} of {cases.length} cases</p></div>
      <div className="flex flex-wrap items-center gap-2"><label className="relative min-w-0 flex-1 basis-48 sm:max-w-[280px]"><span className="sr-only">Search cases</span><Search size={17} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" /><input type="search" value={query} onChange={event => { setQuery(event.target.value); setPage(0); }} placeholder="Search cases" className="w-full rounded-lg border border-border bg-background py-2.5 pl-10 pr-3 text-sm outline-none transition-shadow placeholder:text-muted-foreground/70 focus:border-brand-accent/60 focus:ring-2 focus:ring-brand-accent/20" /></label><div className="flex flex-wrap items-center gap-2 sm:ml-auto"><span className="text-xs font-medium text-muted-foreground">Show</span><div className="w-44"><FormSelect label="Filter cases" value={filter} onValueChange={value => { setFilter(value); setPage(0); }} options={[{ value: 'all', label: 'All cases' }, { value: 'open', label: 'Awaiting action' }, { value: 'refund', label: 'Refund requests' }, { value: 'issue', label: 'Arena issues' }]} /></div></div><span className="text-xs tabular-nums text-muted-foreground">Page {safePage + 1} of {pageCount}</span><span className="inline-flex gap-1.5"><button type="button" aria-label="Previous cases page" disabled={safePage === 0} onClick={() => setPage(current => Math.max(0, current - 1))} className="grid size-8 place-items-center rounded-full border border-border bg-card text-sm transition-colors hover:border-brand-accent/60 hover:text-brand-accent disabled:cursor-not-allowed disabled:opacity-40">‹</button><button type="button" aria-label="Next cases page" disabled={safePage >= pageCount - 1} onClick={() => setPage(current => Math.min(pageCount - 1, current + 1))} className="grid size-8 place-items-center rounded-full border border-border bg-card text-sm transition-colors hover:border-brand-accent/60 hover:text-brand-accent disabled:cursor-not-allowed disabled:opacity-40">›</button></span></div></CardHeader>
      <CardContent>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{loading ? <div role="status" aria-label="Loading cases" className="contents">{Array.from({ length: 4 }, (_, index) => <div key={index} aria-hidden="true" className="rounded-xl border border-border bg-background p-5"><div className="flex items-start justify-between gap-3"><div className="flex-1 space-y-2"><Skeleton className="h-3 w-24" /><Skeleton className="h-5 w-3/5" /></div><Skeleton className="h-6 w-20 rounded-full" /></div><Skeleton className="mt-4 h-3 w-full" /><Skeleton className="mt-2 h-3 w-4/5" /></div>)}</div> : shownCases.map(item => <div key={`${item.kind}-${item._id}`} className="flex min-w-0 flex-col rounded-xl border border-border bg-background p-5 transition-colors hover:border-brand-accent/40">
          <div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0"><p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{item.kind === 'refund' ? 'Refund request' : 'Arena issue'}</p><h3 className="break-words font-display text-lg font-semibold">{item.kind === 'refund' ? `Booking ${item.bookingId}` : item.title}</h3></div><StatusPill tone={['resolved', 'approved', 'processed'].includes(item.status) ? 'success' : 'warning'}>{item.status.replaceAll('_', ' ')}</StatusPill></div>
          <p className="mt-4 line-clamp-3 text-sm leading-relaxed text-muted-foreground">{item.reason ?? item.description ?? 'No description provided.'}</p>
          <div className="mt-auto flex flex-wrap items-end justify-between gap-3 border-t border-border/70 pt-4 text-xs text-muted-foreground"><span className="break-all">{item.kind === 'refund' ? `Amount: PHP ${Number(item.amount ?? 0).toLocaleString()}` : `Priority: ${item.priority ?? 'Not set'}`}</span>{openStatuses.includes(item.status) && <Button variant="outline" size="sm" className="hover:border-brand-accent/60 hover:text-brand-accent" onClick={() => openCase(item)}>Review case</Button>}</div>
        </div>)}</div>
        {!loading && visibleCases.length === 0 && !error && <p className="py-8 text-center text-sm text-muted-foreground">{cases.length === 0 ? 'No reported issues or refund requests.' : 'No cases match these filters.'}</p>}
      </CardContent>
    </Card>
    <dialog ref={setDialogNode} aria-labelledby="dispute-dialog-title" onClose={() => setSelected(null)} onCancel={event => { if (busy) event.preventDefault(); }} className="m-auto w-[calc(100%-2rem)] max-w-xl overflow-visible rounded-2xl border border-border bg-card p-0 text-card-foreground shadow-2xl backdrop:bg-background/60">
      {selected && <div className="max-h-[calc(100vh-2rem)] overflow-y-auto rounded-2xl"><div className="border-b border-border px-6 py-5"><h2 id="dispute-dialog-title" className="font-display text-xl font-semibold">Review {selected.kind === 'refund' ? 'refund request' : 'arena issue'}</h2><p className="mt-1 text-sm text-muted-foreground">Your decision and reason will be shared with requester.</p></div><div className="px-6 py-5">
        {error && <p role="alert" className="mb-4 text-sm text-destructive">{error}</p>}
        <div className="mb-5 rounded-xl bg-muted/50 p-4 text-sm"><p className="font-semibold">{selected.kind === 'refund' ? `Booking ${selected.bookingId}` : selected.title}</p><p className="mt-2 whitespace-pre-wrap text-muted-foreground">{selected.reason ?? selected.description}</p></div>
        <form onSubmit={decide} className="grid gap-4"><div className="grid gap-2 text-sm font-medium"><span>Decision</span><FormSelect label="Case decision" value={decision} onValueChange={setDecision} options={decisions[selected.kind]} portalContainer={dialogNode} /></div><label className="grid gap-2 text-sm font-medium">Reason (sent to requester)<textarea required minLength={5} maxLength={1000} value={reason} onChange={event => setReason(event.target.value)} className="rounded-lg border border-border bg-background p-3" placeholder="Explain your decision" /></label><div className="flex flex-wrap gap-2"><Button type="submit" disabled={busy || reason.trim().length < 5}>{busy ? 'Recording…' : 'Record decision'}</Button><Button type="button" variant="outline" disabled={busy} onClick={() => setSelected(null)}>Cancel</Button></div></form>
      </div></div>}
    </dialog>
  </Page>;
}
