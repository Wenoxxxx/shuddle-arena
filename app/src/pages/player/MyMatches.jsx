import MatchCard from '../../components/tournament/MatchCard';
import MatchSearch from '../../components/tournament/MatchSearch';
import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { useSearchParams } from 'react-router-dom';
import { ChevronDown, SlidersHorizontal } from 'lucide-react';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import Pager from '../../components/shared/Pager';
import SubTabs from '../../components/shared/SubTabs';
import { Button } from '../../components/ui/Button';
import { FormSelect } from '../../components/ui/FormSelect';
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
  // Phones start with the filters folded so the first match is on screen.
  const [filtersOpen] = useState(() => window.innerWidth >= 640);
  const [tournaments, setTournaments] = useState([]);
  const [tournamentId, setTournamentId] = useState(params.get('tournament') ?? '');
  const [day, setDay] = useState('');
  const [filters, setFilters] = useState({ q: '', categoryId: '', courtId: '', status: '' });
  const [mine, setMine] = useState(null);
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);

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
    ? ''
    : (days.some(item => item.date === manilaToday()) ? manilaToday() : days[0].date);
  const activeDay = day || autoDay;
  const mineEffective = mine ?? data?.hasEntry ?? false;

  useEffect(() => {
    if (!tournamentId) return undefined;
    let active = true;
    let inFlight = false;

    async function load(background) {
      if (!active || inFlight) return;
      inFlight = true;
      if (!background) setLoading(true);
      try {
        const query = { page, limit: PAGE_SIZE };
        if (activeDay) query.date = activeDay;
        if (filters.q.trim()) query.q = filters.q.trim();
        if (filters.categoryId) query.categoryId = filters.categoryId;
        if (filters.courtId) query.courtId = filters.courtId;
        if (filters.status) query.status = filters.status;
        if (mineEffective) query.mine = 'true';
        const result = await schedulingApi.player(tournamentId, query);
        if (active) {
          setData(result);
          setError('');
        }
      } catch (failure) {
        if (active && !background) {
          setError(failure.message);
          toast.error(failure.message);
        }
      } finally {
        inFlight = false;
        if (active && !background) setLoading(false);
      }
    }

    const initial = window.setTimeout(() => load(false), filters.q ? 300 : 0);
    const refresh = window.setInterval(() => { if (!document.hidden) load(true); }, 5000);
    return () => {
      active = false;
      window.clearTimeout(initial);
      window.clearInterval(refresh);
    };
  }, [tournamentId, activeDay, filters, mineEffective, page, retry]);

  const tabs = useMemo(() => [
    ...days.map(item => ({ value: item.date, label: item.label })),
  ], [days]);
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

  const activeFilters = Object.values(filters).filter(Boolean).length;
  const setFilter = (name, value) => { setFilters(current => ({ ...current, [name]: value })); setPage(1); };

  return <Page>
    <PageHeader eyebrow="Compete" title="Matches" description="Published tournament matches, grouped by day." />
    <div className="mx-auto w-full max-w-3xl space-y-4">
      <section aria-label="Match filters" className="rounded-xl border border-border bg-card text-sm">
        <div className="space-y-1.5 p-4">
          <label htmlFor="matches-tournament" className="text-xs font-medium text-muted-foreground">Tournament</label>
          <FormSelect id="matches-tournament" label="Tournament" value={tournamentId} disabled={!tournaments.length} className="h-10 font-semibold"
            onValueChange={value => { setTournamentId(value); setDay(''); setPage(1); setMine(null); setData(null); }}
            options={tournaments.length
              ? tournaments.map(item => ({ value: String(item._id ?? item.id), label: item.name }))
              : [{ value: '', label: 'No published tournaments' }]} />
        </div>
        <details className="group border-t border-border" open={filtersOpen}>
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-b-xl px-4 font-semibold text-brand-text hover:bg-muted/40 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring group-open:rounded-none [&::-webkit-details-marker]:hidden">
            <SlidersHorizontal size={16} aria-hidden="true" className="text-brand-accent" />
            Filter matches
            {activeFilters > 0 && <span className="rounded-full bg-brand-accent px-2 py-0.5 text-xs text-white">{activeFilters}<span className="sr-only"> active</span></span>}
            <ChevronDown size={16} aria-hidden="true" className="ml-auto text-muted-foreground transition-transform group-open:rotate-180 motion-reduce:transition-none" />
          </summary>
          <div className="grid min-w-0 grid-cols-1 gap-3 px-4 pb-4 pt-1">
            <MatchSearch value={filters.q} onSearch={term => setFilter('q', term)} />
            <div className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-3">
              <FormSelect label="Filter by category" className="h-10 min-w-0" value={filters.categoryId} onValueChange={value => setFilter('categoryId', value)}
                options={[{ value: '', label: 'All categories' }, ...categories.map(item => ({ value: String(item.id), label: item.name }))]} />
              <FormSelect label="Filter by court" className="h-10 min-w-0" value={filters.courtId} onValueChange={value => setFilter('courtId', value)}
                options={[{ value: '', label: 'All courts' }, ...courts.map(item => ({ value: String(item.id), label: item.name }))]} />
              <FormSelect label="Filter by status" className="h-10 min-w-0" value={filters.status} onValueChange={value => setFilter('status', value)} options={STATUS_OPTIONS} />
            </div>
            <label className="flex min-h-9 w-fit cursor-pointer items-center gap-2 font-medium text-brand-text">
              <input type="checkbox" className="size-4 accent-brand-accent" checked={mineEffective} onChange={event => { setMine(event.target.checked); setPage(1); }} />
              <span>My matches{data?.hasEntry === false && <span className="font-normal text-muted-foreground"> (no entry in this tournament)</span>}</span>
            </label>
          </div>
        </details>
      </section>
      {tabs.length > 0 && <SubTabs tabs={tabs} value={activeDay} onChange={value => { setDay(value); setPage(1); }} label="Tournament days" />}
      {loading ? <p role="status" className="text-sm text-muted-foreground">Loading matches…</p>
        : error ? <p role="alert" className="flex flex-wrap items-center gap-2 text-sm text-destructive">
          {error}<Button size="sm" variant="outline" onClick={() => setRetry(value => value + 1)}>Retry</Button>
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
