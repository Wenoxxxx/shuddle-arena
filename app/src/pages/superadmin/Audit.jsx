import { useEffect, useMemo, useState } from 'react';
import { Activity, ClipboardCheck, Crown, ShieldCheck, UserRound } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/card';
import { Skeleton } from '../../components/ui/skeleton';
import StatCard from '../../components/dashboard/StatCard';
import StatSkeleton from '../../components/dashboard/StatSkeleton';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import StatusPill from '../../components/shared/StatusPill';
import { adminApi } from '../../lib/api';

const label = value => String(value ?? '').replaceAll('_', ' ');
const username = user => [user?.profile?.firstName, user?.profile?.lastName].filter(Boolean).join(' ');
const roleChips = roles => (roles?.length ? roles : ['unknown']).map(role => `player · ${role}`).join('  ');

const COLUMNS = [
  { key: 'superadmin', title: 'Superadmin', icon: ShieldCheck, accent: 'purple' },
  { key: 'court_owner', title: 'Court Owner', icon: Crown, accent: 'amber' },
  { key: 'staff', title: 'Staff', icon: ClipboardCheck, accent: 'teal' },
  { key: 'player', title: 'Player', icon: UserRound, accent: 'blue' },
];

function EntryCard({ entry }) {
  const actorRoles = entry.actorUser?.roles ?? [];
  const playerTag = actorRoles.includes('player') ? `player-[${actorRoles.join(', ')}]` : null;
  return <li className="group flex items-center gap-2.5 rounded-lg border border-border/60 bg-muted/20 px-2.5 py-2">
    <span className="grid size-7 shrink-0 place-items-center rounded-md bg-brand-accent/10 text-brand-accent"><Activity size={15} aria-hidden="true" /></span>
    <span className="min-w-0 flex-1 text-xs">
      <span className="block truncate font-medium text-foreground" title={entry.reason}>{entry.reason}</span>
      <span className="mt-0.5 block truncate text-muted-foreground">
        <span className="capitalize">{label(entry.action)}</span> · {entry.targetType} · <time dateTime={entry.createdAt} title={entry.createdAt ? new Date(entry.createdAt).toLocaleString() : ''} className="tabular-nums">{entry.createdAt ? new Date(entry.createdAt).toLocaleDateString() : '—'}</time>
      </span>
      <span className="mt-0.5 block truncate text-muted-foreground">by {username(entry.actorUser) || entry.actorUser?.email || 'Unknown'}{playerTag ? ` · ${playerTag}` : ''}</span>
    </span>
    {actorRoles.length > 0 && <StatusPill tone="brand">{actorRoles[0].replaceAll('_', ' ')}</StatusPill>}
  </li>;
}

export default function AuditPage() {
  const [columns, setColumns] = useState({ superadmin: [], court_owner: [], staff: [], player: [] });
  const [totals, setTotals] = useState({});
  const [pages, setPages] = useState({ superadmin: 0, court_owner: 0, staff: 0, player: 0 });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [playerRole, setPlayerRole] = useState('all');
  const PAGE_SIZE = 8;

  useEffect(() => {
    let active = true;
    Promise.all(COLUMNS.map(async ({ key }) => {
      const { data, meta } = await adminApi.audit({ actorRole: key, limit: 100 });
      return [key, data, meta?.total ?? data.length];
    })).then(results => {
      if (!active) return;
      setColumns(Object.fromEntries(results.map(([key, data]) => [key, data])));
      setTotals(Object.fromEntries(results.map(([key, , total]) => [key, total])));
      setError('');
    }).catch(failure => { if (active) setError(failure.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const playerRoles = useMemo(() => {
    const roles = new Set();
    columns.player.forEach(entry => (entry.actorUser?.roles ?? []).forEach(role => roles.add(role)));
    return [...roles].sort();
  }, [columns.player]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const textOf = entry => [entry.action, entry.targetType, entry.reason, entry.targetId, entry.actorId,
      entry.targetUser?.email, username(entry.targetUser), entry.actorUser?.email, username(entry.actorUser),
      roleChips(entry.actorUser?.roles)].map(label).join(' ').toLowerCase();
    return Object.fromEntries(COLUMNS.map(({ key }) => {
      const rows = columns[key].filter(entry => textOf(entry).includes(needle)).filter(entry =>
        key !== 'player' || playerRole === 'all' || (entry.actorUser?.roles ?? []).includes(playerRole));
      return [key, rows];
    }));
  }, [columns, query, playerRole]);
  const pageCount = key => Math.max(1, Math.ceil(filtered[key].length / PAGE_SIZE));
  const safePage = key => Math.min(pages[key], pageCount(key) - 1);
  const shown = key => filtered[key].slice(safePage(key) * PAGE_SIZE, safePage(key) * PAGE_SIZE + PAGE_SIZE);
  const goPage = (key, delta) => setPages(current => {
    const count = Math.max(1, Math.ceil(filtered[key].length / PAGE_SIZE));
    return { ...current, [key]: Math.min(count - 1, Math.max(0, current[key] + delta)) };
  });

  return <Page>
    <PageHeader title="Audit history" description="Activity cards for every role — newest first, 8 per page." />

    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {loading ? COLUMNS.map(({ title }) => <StatSkeleton key={title} title={title} icon={Activity} />) : COLUMNS.map(({ key, title, icon }) => (
        <StatCard key={key} title={title} value={String(totals[key] ?? columns[key].length)} icon={icon} accent="green" trendLabel="recorded actions" />
      ))}
    </div>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <div className="flex flex-wrap items-center gap-2">
      <label className="relative min-w-0 flex-1 basis-48 sm:max-w-[280px]"><span className="sr-only">Search audit history</span><input type="search" value={query} onChange={event => { setQuery(event.target.value); setPages({ superadmin: 0, court_owner: 0, staff: 0, player: 0 }); }} placeholder="Search activity, reason, or ID" className="w-full rounded-lg border border-border bg-background py-2.5 pl-10 pr-3 text-sm outline-none transition-shadow placeholder:text-muted-foreground/70 focus:border-brand-accent/60 focus:ring-2 focus:ring-brand-accent/20" /></label>
    </div>

    <div className="grid items-stretch gap-4 xl:grid-cols-4 md:grid-cols-2">
      {COLUMNS.map(({ key, title, icon: Icon }) => (
        <Card key={key} size="sm" className="flex h-[620px] min-w-0 flex-col">
          <CardHeader className="flex shrink-0 flex-col items-stretch gap-3 pb-4">
            <div className="flex items-center gap-2"><span className="grid size-8 shrink-0 place-items-center rounded-lg bg-brand-accent/10 text-brand-accent"><Icon size={16} aria-hidden="true" /></span><CardTitle>{title}</CardTitle></div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
              <span className="tabular-nums">Page {safePage(key) + 1} of {pageCount(key)}</span>
              <span className="inline-flex gap-1.5">
                <button type="button" aria-label={`Previous ${title} page`} disabled={safePage(key) === 0} onClick={() => goPage(key, -1)} className="grid size-8 place-items-center rounded-full border border-border bg-card text-sm transition-colors hover:border-brand-accent/60 hover:text-brand-accent disabled:cursor-not-allowed disabled:opacity-40">‹</button>
                <button type="button" aria-label={`Next ${title} page`} disabled={safePage(key) >= pageCount(key) - 1} onClick={() => goPage(key, 1)} className="grid size-8 place-items-center rounded-full border border-border bg-card text-sm transition-colors hover:border-brand-accent/60 hover:text-brand-accent disabled:cursor-not-allowed disabled:opacity-40">›</button>
              </span>
            </div>
            {key === 'player' && playerRoles.length > 0 && <div className="flex flex-wrap gap-1.5" role="group" aria-label="Player roles">
              {['all', ...playerRoles].map(role => (
                <button key={role} type="button" onClick={() => { setPlayerRole(role); setPages(current => ({ ...current, player: 0 })); }} aria-pressed={playerRole === role}
                  className={`rounded-full px-2.5 py-1 text-xs font-semibold transition-colors ${playerRole === role ? 'bg-brand-accent text-white' : 'border border-border bg-muted/40 text-muted-foreground hover:border-brand-accent/60 hover:text-foreground'}`}>
                  {role === 'all' ? 'All' : `player[${role}]`}
                </button>
              ))}
            </div>}
          </CardHeader>
          <CardContent className="min-h-0 flex-1 overflow-y-auto">
            {loading ? <div role="status" aria-label={`Loading ${title} activity`} className="space-y-2">{Array.from({ length: 3 }, (_, index) => <div key={index} className="flex items-center gap-2.5"><Skeleton className="size-7 rounded-md" /><div className="flex-1 space-y-1.5"><Skeleton className="h-3 w-3/4" /><Skeleton className="h-3 w-1/2" /></div></div>)}</div>
              : shown(key).length ? <ol className="space-y-2">{shown(key).map(entry => <EntryCard key={entry._id} entry={entry} />)}</ol>
              : <p className="py-6 text-center text-sm text-muted-foreground">No activity recorded.</p>}
          </CardContent>
        </Card>
      ))}
    </div>
  </Page>;
}
