import MatchCard from '../../components/tournament/MatchCard';
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Trophy } from 'lucide-react';
import MatchSearch from '../../components/tournament/MatchSearch';
import Page from '../../components/shared/Page';
import Pager from '../../components/shared/Pager';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/input';
import { schedulingApi } from '../../lib/api';

const PAGE_SIZE = 20;
const selectClass = 'h-10 min-w-0 rounded-lg border border-border bg-background px-3 text-sm';

export default function TournamentSchedulePage() {
  const { id } = useParams();
  const [data, setData] = useState(null);
  const [filters, setFilters] = useState({ categoryId: '', courtId: '', date: '', q: '' });
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let active = true;
    let pending = false;
    const refresh = () => {
      if (pending) return;
      pending = true;
      schedulingApi.player(id, { page, limit: PAGE_SIZE, ...Object.fromEntries(Object.entries(filters).filter(([, value]) => value)) })
      .then(result => { if (active) { setData(result); setError(''); } })
      .catch(failure => { if (active) setError(failure.message); })
      .finally(() => { if (active) setLoading(false); })
        .finally(() => { pending = false; });
    };
    refresh();
    const timer = window.setInterval(() => { if (!document.hidden) refresh(); }, 5000);
    return () => { active = false; window.clearInterval(timer); };
  }, [id, page, filters, retry]);

  const matches = data?.data ?? [];
  const pages = Math.max(1, Math.ceil((data?.meta?.total ?? 0) / PAGE_SIZE));
  const setFilter = (name, value) => { setLoading(true); setFilters(current => ({ ...current, [name]: value })); setPage(1); };
  const categories = data?.filters?.categories ?? [];
  return <Page>
    <div className="mx-auto w-full max-w-3xl space-y-4">
      <header className="flex flex-wrap items-center gap-3">
        <Link aria-label="Back to tournament" to={'/player/tournaments/' + id} className="rounded-lg border p-2"><ArrowLeft size={18}/></Link>
        <div className="min-w-0 flex-1"><h1 className="font-display text-xl font-bold">Player portal</h1>
          <p className="break-words text-sm text-muted-foreground">{data?.tournament ?? 'Tournament schedule'} · Manila time</p></div>
        <Link to="/player/history" className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-sm"><Trophy size={16}/> History</Link>
      </header>
      <MatchSearch value={filters.q} onSearch={term => setFilter('q', term)} />
      <details className="rounded-lg border px-3 py-2 text-sm"><summary className="cursor-pointer font-medium">Filter matches</summary>
        <div className="mt-2 grid min-w-0 gap-2 sm:grid-cols-3">
          <select aria-label="Filter by category" className={selectClass} value={filters.categoryId} onChange={e => setFilter('categoryId', e.target.value)}>
            <option value="">All categories</option>{categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <select aria-label="Filter by court" className={selectClass} value={filters.courtId} onChange={e => setFilter('courtId', e.target.value)}>
            <option value="">All courts</option>{data?.filters?.courts.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <Input aria-label="Filter by Manila date" type="date" value={filters.date} onChange={e => setFilter('date', e.target.value)}/>
        </div>
      </details>
      {loading ? <p role="status">Loading schedule…</p> : error ? <p role="alert">{error} <Button onClick={() => { setLoading(true); setRetry(r => r + 1); }}>Retry</Button></p>
        : matches.length === 0 ? <p>No matches for these filters.</p>
          : matches.map(match => <MatchCard key={match.id} match={match} category={categories.find(c => c.id === match.categoryId)?.name}/>)}
      {!loading && !error && <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
        <span>Page {page} of {pages} · {data?.meta?.total ?? 0} matches</span>
        <Pager page={page - 1} pageCount={pages} label={'Page ' + page + ' of ' + pages}
          onPrev={() => { setLoading(true); setPage(p => p - 1); }} onNext={() => { setLoading(true); setPage(p => p + 1); }}/>
      </div>}
    </div>
  </Page>;
}
