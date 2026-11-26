import { playerName } from '../../../../shared/player-name.mjs';
import { useEffect, useMemo, useState } from 'react';
import { Activity, ClipboardCheck, Crown, ShieldCheck, UserRound } from 'lucide-react';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/Button';
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import Pager from '../../components/shared/Pager';
import SearchInput from '../../components/shared/SearchInput';
import { Skeleton } from '../../components/ui/skeleton';
import StatCard from '../../components/dashboard/StatCard';
import StatSkeleton from '../../components/dashboard/StatSkeleton';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import { adminApi } from '../../lib/api';

const label = value => String(value ?? '').replaceAll('_', ' ');
const username = user => playerName(user?.profile);
const roleChips = roles => (roles?.length ? roles : ['unknown']).map(role => `player · ${role}`).join('  ');
// Hard-deleted actors only leave their roles on the entry.
const actorRoles = entry => entry.actorUser?.roles ?? entry.actorRoles ?? [];
/** The email and name an account_deleted entry saved before the user was removed. */
const deletedAccount = entry => {
  if (entry.action !== 'account_deleted' || entry.targetUser) return null;
  try { return JSON.parse(entry.before); } catch { return null; }
};

const COLUMNS = [
  { key: 'superadmin', title: 'Superadmin', icon: ShieldCheck, accent: 'purple' },
  { key: 'court_owner', title: 'Court Owner', icon: Crown, accent: 'amber' },
  { key: 'staff', title: 'Staff', icon: ClipboardCheck, accent: 'teal' },
  { key: 'player', title: 'Player', icon: UserRound, accent: 'blue' },
];

function EntryCard({ entry }) {
  const actor = username(entry.actorUser) || entry.actorUser?.email || (entry.actorId ? 'Deleted account' : 'System');
  const removed = deletedAccount(entry);
  // Fixed row height keeps every column's five entries on the same baseline.
  return <li className="group flex h-16 items-center gap-2 rounded-lg border border-border/60 bg-muted/20 px-2">
    <span className="grid size-6 shrink-0 place-items-center rounded-md bg-brand-accent/10 text-brand-accent"><Activity size={13} aria-hidden="true" /></span>
    <span className="min-w-0 flex-1 text-[11px] leading-snug">
      <span className="block truncate text-xs font-medium text-foreground" title={entry.reason}>{entry.reason}</span>
      <span className="mt-px block truncate text-muted-foreground">
        <span className="capitalize">{label(entry.action)}</span> · {entry.targetType} · <time dateTime={entry.createdAt} title={entry.createdAt ? new Date(entry.createdAt).toLocaleString() : ''} className="tabular-nums">{entry.createdAt ? new Date(entry.createdAt).toLocaleDateString() : '—'}</time>
      </span>
      {/* One line either way: the card height is fixed so columns line up. */}
      <span className="mt-px block truncate text-muted-foreground" title={removed ? removed.email : actorRoles(entry).join(', ')}>by {actor}{removed && ` · removed ${removed.name || removed.email}`}</span>
    </span>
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
  const PAGE_SIZE = 5;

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
    columns.player.forEach(entry => actorRoles(entry).forEach(role => roles.add(role)));
    return [...roles].sort();
  }, [columns.player]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const textOf = entry => [entry.action, entry.targetType, entry.reason, entry.targetId, entry.actorId,
      entry.targetUser?.email, username(entry.targetUser), entry.actorUser?.email, username(entry.actorUser),
      deletedAccount(entry)?.email, deletedAccount(entry)?.name, roleChips(actorRoles(entry))].map(label).join(' ').toLowerCase();
    return Object.fromEntries(COLUMNS.map(({ key }) => {
      const rows = columns[key].filter(entry => textOf(entry).includes(needle)).filter(entry =>
        key !== 'player' || playerRole === 'all' || actorRoles(entry).includes(playerRole));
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
    <PageHeader title="Audit history" description="Activity cards for every role — newest first, 5 per page." />

    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {loading ? COLUMNS.map(({ title }) => <StatSkeleton key={title} title={title} icon={Activity} />) : COLUMNS.map(({ key, title, icon }) => (
        <StatCard key={key} title={title} value={String(totals[key] ?? columns[key].length)} icon={icon} accent="green" trendLabel="recorded actions" />
      ))}
    </div>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <div className="flex flex-wrap items-center gap-2">
      <SearchInput label="Search audit history" placeholder="Search activity, reason, or ID" type="search" value={query} onChange={event => { setQuery(event.target.value); setPages({ superadmin: 0, court_owner: 0, staff: 0, player: 0 }); }} className="flex-1 basis-48 sm:max-w-xs" />
      {playerRoles.length > 0 && <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter player activity by role">
        <span className="text-xs text-muted-foreground">Player role:</span>
        {['all', ...playerRoles].map(role => (
          <Button key={role} type="button" size="xs" variant={playerRole === role ? 'default' : 'outline'} onClick={() => { setPlayerRole(role); setPages(current => ({ ...current, player: 0 })); }} aria-pressed={playerRole === role} className="capitalize">
            {role === 'all' ? 'All' : label(role)}
          </Button>
        ))}
      </div>}
    </div>

    <div className="grid items-stretch gap-4 xl:grid-cols-4 md:grid-cols-2">
      {COLUMNS.map(({ key, title, icon: Icon }) => (
        <Card key={key} size="sm" className="flex min-w-0 flex-col">
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><span className="grid size-8 shrink-0 place-items-center rounded-lg bg-brand-accent/10 text-brand-accent"><Icon size={16} aria-hidden="true" /></span>{title}</CardTitle>
            <CardDescription><Badge variant="secondary" className="tabular-nums">Page {safePage(key) + 1} of {pageCount(key)}</Badge></CardDescription>
            <CardAction><Pager page={safePage(key)} pageCount={pageCount(key)} name={`${title} page`} onPrev={() => goPage(key, -1)} onNext={() => goPage(key, 1)} /></CardAction>
          </CardHeader>
          <CardContent className="min-h-[352px] flex-1">
            {loading ? <div role="status" aria-label={`Loading ${title} activity`} className="space-y-2">{Array.from({ length: 3 }, (_, index) => <div key={index} className="flex items-center gap-2.5"><Skeleton className="size-7 rounded-md" /><div className="flex-1 space-y-1.5"><Skeleton className="h-3 w-3/4" /><Skeleton className="h-3 w-1/2" /></div></div>)}</div>
              : shown(key).length ? <ol className="space-y-2">{shown(key).map(entry => <EntryCard key={entry._id} entry={entry} />)}</ol>
              : <p className="py-6 text-center text-sm text-muted-foreground">No activity recorded.</p>}
          </CardContent>
        </Card>
      ))}
    </div>
  </Page>;
}
