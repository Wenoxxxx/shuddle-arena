import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Search, Trophy, X } from 'lucide-react';
import Page from '../../components/shared/Page';
import Pager from '../../components/shared/Pager';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/input';
import { schedulingApi } from '../../lib/api';

const PAGE_SIZE = 20;
const dateFormat = new Intl.DateTimeFormat('en-PH', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric' });
const timeFormat = new Intl.DateTimeFormat('en-PH', { timeZone: 'Asia/Manila', hour: '2-digit', minute: '2-digit' });
const selectClass = 'h-10 min-w-0 rounded-lg border border-border bg-background px-3 text-sm';
const statusNames = { scheduled: 'Pending', live: 'Live', completed: 'Finished', walkover: 'Walkover' };

function MatchCard({ match, category }) {
  const when = match.scheduledAt && new Date(match.scheduledAt);
  return <article aria-label={[category, match.round].filter(Boolean).join(' · ')}
    className="min-w-0 divide-y divide-slate-600/60 rounded-xl border border-slate-600/60 bg-slate-800 px-4 text-slate-100 shadow-sm">
    <header className="flex flex-wrap items-center gap-x-3 gap-y-1.5 py-3 text-xs font-semibold uppercase tracking-wide">
      {when ? <><time dateTime={match.scheduledAt}>{dateFormat.format(when)} · {timeFormat.format(when)}</time>
        <span className="max-w-full break-words rounded bg-amber-300/10 px-2 py-1 text-amber-300">{match.court}</span></>
        : <span>Time to be announced</span>}
      <span className={match.status === 'live' ? 'ml-auto text-emerald-300' : 'ml-auto text-slate-300'}>{statusNames[match.status]}</span>
    </header>
    {match.sides.map((side, index) => {
      const names = typeof side === 'string' ? [side] : side.rosterNames ?? side.names;
      const points = match.scores.map(game => index === 0 ? game.a : game.b);
      return <div key={index} className="flex items-center justify-between gap-3 py-4">
        <div className="min-w-0">
          {names.map((name, i) => <p key={i} className="break-words font-display text-base font-semibold uppercase leading-snug">{name}</p>)}
          {side.team && side.team !== 'None' && <p className="mt-1 break-words text-xs font-medium uppercase tracking-wide text-slate-300">{side.team}</p>}
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          <span aria-label="Game scores" className="font-mono text-xl font-bold tabular-nums">{points.length ? points.join(' · ') : match.status === 'scheduled' ? '0' : '—'}</span>
          {match.winnerSide === index && <span className="rounded bg-emerald-800 px-2 py-0.5 text-xs font-bold uppercase text-white">Won</span>}
        </div>
      </div>;
    })}
    <footer className="break-words py-3 text-xs font-semibold uppercase tracking-wide text-slate-300">
      {category} {match.group ? '[Group ' + match.group + ']' : match.round}
    </footer>
  </article>;
}

export default function TournamentSchedulePage() {
  const { id } = useParams();
  const [data, setData] = useState(null);
  const [filters, setFilters] = useState({ categoryId: '', courtId: '', date: '', q: '' });
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let active = true;
    schedulingApi.player(id, { page, limit: PAGE_SIZE, ...Object.fromEntries(Object.entries(filters).filter(([, value]) => value)) })
      .then(result => { if (active) { setData(result); setError(''); } })
      .catch(failure => { if (active) setError(failure.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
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
      <form className="flex items-center gap-1 rounded-xl border border-slate-600 bg-slate-950 p-1.5 text-white"
        onSubmit={event => { event.preventDefault(); setFilter('q', search.trim()); }}>
        <input type="text" aria-label="Search player or team" placeholder="Search by player or team" className="min-w-0 flex-1 rounded bg-transparent px-3 py-2 placeholder:text-slate-400"
          value={search} onChange={event => setSearch(event.target.value)} />
        {(search || filters.q) && <button type="button" aria-label="Clear search" className="rounded p-2" onClick={() => { setSearch(''); setFilter('q', ''); }}><X size={18}/></button>}
        <button type="submit" aria-label="Search" className="rounded-lg bg-indigo-600 px-4 py-2.5 hover:bg-indigo-500"><Search size={18}/></button>
      </form>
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
