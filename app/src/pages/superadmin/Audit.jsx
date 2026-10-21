import { useEffect, useState } from 'react';
import { Activity, Clock3, Search, ShieldCheck } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/card';
import { FormSelect } from '../../components/ui/FormSelect';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import { adminApi } from '../../lib/api';

const label = value => String(value ?? '').replaceAll('_', ' ');
const username = user => [user?.profile?.firstName, user?.profile?.lastName].filter(Boolean).join(' ');

export default function AuditPage() {
  const [entries, setEntries] = useState([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [type, setType] = useState('all');

  useEffect(() => {
    let active = true;
    adminApi.audit().then(({ data }) => { if (active) setEntries(data); })
      .catch(failure => { if (active) setError(failure.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const types = [...new Set(entries.map(entry => entry.targetType).filter(Boolean))].sort();
  const visibleEntries = entries.filter(entry => {
    const matchesType = type === 'all' || entry.targetType === type;
    const text = [entry.action, entry.targetType, entry.reason, entry.targetId, entry.actorId,
      entry.targetUser?.email, username(entry.targetUser), entry.actorUser?.email, username(entry.actorUser)]
      .map(label).join(' ').toLowerCase();
    return matchesType && text.includes(query.trim().toLowerCase());
  });

  return <Page>
    <PageHeader eyebrow="Accountability" title="Audit history" description="A record of administrative decisions, changes, and the people who made them." />

    <div className="grid gap-4 sm:grid-cols-3">
      <Card><CardContent className="flex items-center gap-4 py-5"><span className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand-accent/10 text-brand-accent"><Activity size={21} /></span><div><p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Actions loaded</p><p className="font-display text-2xl font-bold">{entries.length}</p></div></CardContent></Card>
      <Card><CardContent className="flex items-center gap-4 py-5"><span className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand-accent/10 text-brand-accent"><ShieldCheck size={21} /></span><div><p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Record types</p><p className="font-display text-2xl font-bold">{types.length}</p></div></CardContent></Card>
      <Card><CardContent className="flex items-center gap-4 py-5"><span className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand-accent/10 text-brand-accent"><Clock3 size={21} /></span><div><p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Showing</p><p className="font-display text-2xl font-bold">{visibleEntries.length}</p></div></CardContent></Card>
    </div>

    {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
    <Card>
      <CardHeader className="gap-4 sm:flex-row sm:items-center sm:justify-between"><div><CardTitle className="font-display text-xl">Activity log</CardTitle><p className="mt-1 text-sm text-muted-foreground">Search actions, reasons, or IDs in the loaded history.</p></div><span className="text-xs text-muted-foreground">{visibleEntries.length} of {entries.length} records</span></CardHeader>
      <CardContent>
        <div className="mb-6 flex flex-col gap-3 sm:flex-row">
          <label className="relative min-w-0 flex-1"><span className="sr-only">Search audit history</span><Search size={17} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" /><input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search activity, reason, or ID" className="w-full rounded-lg border border-border bg-background py-2.5 pl-10 pr-3 text-sm" /></label>
          <div className="sm:w-48"><FormSelect label="Filter by record type" value={type} onValueChange={setType} options={[{ value: 'all', label: 'All record types' }, ...types.map(value => ({ value, label: label(value) }))]} /></div>
        </div>

        {visibleEntries.length > 0 && <ol className="relative space-y-4 border-l border-border ml-3 pl-6">
          {visibleEntries.map(entry => <li key={entry._id} className="relative min-w-0 rounded-xl border border-border bg-background p-4 sm:p-5">
            <span aria-hidden="true" className="absolute -left-[31px] top-6 size-3 rounded-full border-2 border-card bg-brand-accent ring-1 ring-brand-accent" />
            <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
              <div className="min-w-0"><span className="inline-flex rounded-full bg-brand-accent/10 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide text-brand-accent">{label(entry.targetType) || 'Record'}</span><h3 className="mt-2 font-display text-base font-semibold capitalize text-foreground">{label(entry.action) || 'Administrative action'}</h3></div>
              <time dateTime={entry.createdAt} className="text-xs text-muted-foreground">{entry.createdAt ? new Date(entry.createdAt).toLocaleString() : 'Date unavailable'}</time>
            </div>
            <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-relaxed text-foreground">{entry.reason || 'No reason recorded.'}</p>
            <dl className="mt-4 grid gap-3 border-t border-border/70 pt-4 text-xs sm:grid-cols-2">
              <div className="min-w-0"><dt className="font-medium text-muted-foreground">Target ID</dt><dd className="mt-1 break-all font-mono text-foreground">{String(entry.targetId ?? '—')}</dd>{entry.targetUser && <dd className="mt-2 break-words text-foreground"><span className="font-medium">{username(entry.targetUser) || 'Name unavailable'}</span><br /><span className="break-all text-muted-foreground">{entry.targetUser.email ?? 'Email unavailable'}</span></dd>}</div>
              <div className="min-w-0"><dt className="font-medium text-muted-foreground">Recorded by</dt><dd className="mt-1 break-all font-mono text-foreground">{String(entry.actorId ?? '—')}</dd>{entry.actorUser && <dd className="mt-2 break-words text-foreground"><span className="font-medium">{username(entry.actorUser) || 'Name unavailable'}</span><br /><span className="break-all text-muted-foreground">{entry.actorUser.email ?? 'Email unavailable'}</span></dd>}</div>
            </dl>
            {(entry.before || entry.after) && <div className="mt-4 grid gap-3 rounded-lg bg-muted/40 p-3 text-xs sm:grid-cols-2"><div className="min-w-0"><p className="mb-1 font-semibold uppercase tracking-wide text-muted-foreground">Before</p><p className="whitespace-pre-wrap break-all font-mono text-foreground">{entry.before || '—'}</p></div><div className="min-w-0"><p className="mb-1 font-semibold uppercase tracking-wide text-muted-foreground">After</p><p className="whitespace-pre-wrap break-all font-mono text-foreground">{entry.after || '—'}</p></div></div>}
          </li>)}
        </ol>}
        {!loading && !error && visibleEntries.length === 0 && <p className="py-10 text-center text-sm text-muted-foreground">{entries.length === 0 ? 'No administrative actions recorded.' : 'No actions match your search or filter.'}</p>}
        {loading && <p role="status" className="py-10 text-center text-sm text-muted-foreground">Loading audit history…</p>}
      </CardContent>
    </Card>
  </Page>;
}
