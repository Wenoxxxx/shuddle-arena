import MatchCard from '../../components/tournament/MatchCard';
import MatchSearch from '../../components/tournament/MatchSearch';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { useSearchParams } from 'react-router-dom';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import Pager from '../../components/shared/Pager';
import SubTabs from '../../components/shared/SubTabs';
import { Button } from '../../components/ui/Button';
import { schedulingApi, tournamentApi } from '../../lib/api';

const PAGE_SIZE = 20;
const STATUS_OPTIONS = [
  { value: '', label: 'All statuses' },
  { value: 'scheduled', label: 'Pending' },
  { value: 'live', label: 'Live' },
  { value: 'completed', label: 'Completed' },
  { value: 'walkover', label: 'Walkover' },
];
const manilaToday = () => new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit',
}).format(new Date());

export default function MatchesPage() {
  const [params] = useSearchParams();
  const [tournaments, setTournaments] = useState([]);
  const [tournamentId, setTournamentId] = useState(params.get('tournament') ?? '');
  const [day, setDay] = useState('');
  const [filters, setFilters] = useState({ q: '', categoryId: '', courtId: '', status: '' });
  const [mine, setMine] = useState(null);
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    tournamentApi.list({ page: 1, limit: 100 }).then(result => {
      if (!active) return;
      const published = (result?.data ?? []).filter(item => item.schedulePublishedAt);
      setTournaments(published);
      setTournamentId(current => current || (published[0] ? String(published[0]._id ?? published[0].id) : ''));
    }).catch(() => { if (active) setTournaments([]); });
    return () => { active = false; };
  }, []);

  const days = useMemo(() => data?.days ?? [], [data]);
  const autoDay = !days.length
    ? (data?.unscheduledCount ? 'tba' : '')
    : (days.some(item => item.date === manilaToday()) ? manilaToday() : days[0].date);
  const activeDay = day || autoDay;
  const mineEffective = mine ?? data?.hasEntry ?? false;

  const load = useCallback(async () => {
    if (!tournamentId) return;
    setLoading(true);
    try {
      const query = { page, limit: PAGE_SIZE };
      if (activeDay && activeDay !== 'tba') query.date = activeDay;
      if (activeDay === 'tba') query.tba = 'true';
      if (filters.q.trim()) query.q = filters.q.trim();
      if (filters.categoryId) query.categoryId = filters.categoryId;
      if (filters.courtId) query.courtId = filters.courtId;
      if (filters.status) query.status = filters.status;
      if (mineEffective) query.mine = 'true';
      const result = await schedulingApi.player(tournamentId, query);
      setData(result);
      setError('');
    } catch (failure) {
      setError(failure.message);
      toast.error(failure.message);
    } finally {
      setLoading(false);
    }
  }, [tournamentId, activeDay, filters, mineEffective, page]);

  useEffect(() => {
    const timer = window.setTimeout(load, filters.q ? 300 : 0);
    return () => window.clearTimeout(timer);
  }, [load, filters.q]);
  useEffect(() => {
    if (!tournamentId) return undefined;
    const timer = window.setInterval(() => { if (!document.hidden) load(); }, 5000);
    return () => window.clearInterval(timer);
  }, [tournamentId, load]);

  const tabs = useMemo(() => [
    ...days.map(item => ({ value: item.date, label: item.label })),
    ...(data?.unscheduledCount ? [{ value: 'tba', label: `To be announced (${data.unscheduledCount})` }] : []),
  ], [days, data]);
  const matches = useMemo(() => {
    const term = filters.q.trim().toLowerCase();
    return (data?.data ?? []).map(match => {
      if (!term || match.mySide === 0 || match.mySide === 1) return match;
      const hits = match.sides.map(side => (Array.isArray(side) ? [] : (side.names ?? [])).join(' ').toLowerCase().includes(term));
      return { ...match, mySide: hits[0] && !hits[1] ? 0 : hits[1] && !hits[0] ? 1 : match.mySide ?? null };
    });
  }, [data, filters.q]);
  const categories = useMemo(() => data?.filters?.categories ?? [], [data]);
  const categoryById = useMemo(() => new Map(categories.map(item => [String(item.id), item.name])), [categories]);
  const courts = useMemo(() => data?.filters?.courts ?? [], [data]);
  const pages = Math.max(1, Math.ceil((data?.meta?.total ?? 0) / PAGE_SIZE));

  const setFilter = (name, value) => { setFilters(current => ({ ...current, [name]: value })); setPage(1); };

  return <Page>
    <PageHeader eyebrow="Play" title="Matches" description="Published tournament matches, grouped by day." />
    <div className="mx-auto w-full max-w-3xl space-y-4">
      <label className="grid gap-1 text-sm">Tournament
        <select aria-label="Tournament" className="h-10 min-w-0 rounded-lg border border-border bg-background px-3"
          value={tournamentId} onChange={event => { setTournamentId(event.target.value); setDay(''); setPage(1); setMine(null); setData(null); }}>
          {tournaments.map(item => <option key={String(item._id ?? item.id)} value={String(item._id ?? item.id)}>{item.name}</option>)}
        </select>
      </label>
      {tabs.length > 0 && <SubTabs tabs={tabs} value={activeDay} onChange={value => { setDay(value); setPage(1); }} label="Tournament days" />}
      <details className="rounded-lg border px-3 py-2 text-sm" open>
        <summary className="cursor-pointer font-medium">Filter matches</summary>
        <div className="mt-2 grid min-w-0 gap-2">
          <MatchSearch value={filters.q} onSearch={term => setFilter('q', term)} />
          <div className="grid gap-2 sm:grid-cols-3">
            <select aria-label="Filter by category" className="h-10 min-w-0 rounded-lg border border-border bg-background px-3"
              value={filters.categoryId} onChange={event => setFilter('categoryId', event.target.value)}>
              <option value="">All categories</option>{categories.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
            <select aria-label="Filter by court" className="h-10 min-w-0 rounded-lg border border-border bg-background px-3"
              value={filters.courtId} onChange={event => setFilter('courtId', event.target.value)}>
              <option value="">All courts</option>{courts.map(item => <option key={String(item.id)} value={String(item.id)}>{item.name}</option>)}
            </select>
            <select aria-label="Filter by status" className="h-10 min-w-0 rounded-lg border border-border bg-background px-3"
              value={filters.status} onChange={event => setFilter('status', event.target.value)}>
              {STATUS_OPTIONS.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}
            </select>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={mineEffective} onChange={event => { setMine(event.target.checked); setPage(1); }} />
            My matches{data?.hasEntry === false ? ' (no entry in this tournament)' : ''}
          </label>
        </div>
      </details>
      {loading ? <p role="status" className="text-sm text-muted-foreground">Loading matches…</p>
        : error ? <p role="alert" className="flex flex-wrap items-center gap-2 text-sm text-destructive">
          {error}<Button size="sm" variant="outline" onClick={() => load()}>Retry</Button>
        </p>
          : matches.length === 0 ? <p className="text-sm text-muted-foreground">No matches for these filters.</p>
            : <div className="space-y-2">
              {matches.map(match => <MatchCard key={match.id} match={match} category={categoryById.get(String(match.categoryId))} />)}
            </div>}
      {!loading && !error && <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
        <span>Page {page} of {pages} · {data?.meta?.total ?? 0} matches</span>
        <Pager page={page - 1} pageCount={pages} label={`Page ${page} of ${pages}`}
          onPrev={() => { setLoading(true); setPage(value => Math.max(1, value - 1)); }}
          onNext={() => { setLoading(true); setPage(value => Math.min(pages, value + 1)); }} />
      </div>}
    </div>
  </Page>;
}
