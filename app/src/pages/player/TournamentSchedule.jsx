import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import Pager from '../../components/shared/Pager';
import { Button } from '../../components/ui/Button';
import { Card, CardContent } from '../../components/ui/card';
import { Input } from '../../components/ui/input';
import { schedulingApi } from '../../lib/api';

const PAGE_SIZE = 20;
const formatTime = value => new Intl.DateTimeFormat('en-PH', {
  timeZone: 'Asia/Manila', dateStyle: 'medium', timeStyle: 'short',
}).format(new Date(value));

export default function TournamentSchedulePage() {
  const { id } = useParams();
  const [data, setData] = useState(null);
  const [filters, setFilters] = useState({ categoryId: '', courtId: '', date: '', q: '' });
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const result = await schedulingApi.player(id, {
        page, limit: PAGE_SIZE,
        ...Object.fromEntries(Object.entries(filters).filter(([, value]) => value)),
      });
      setData(result);
      setError('');
    } catch (failure) { setError(failure.message); }
    finally { setLoading(false); }
  }, [id, page, filters]);
  useEffect(() => {
    const timer = window.setTimeout(load, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const matches = data?.data ?? [];
  const pages = Math.max(1, Math.ceil((data?.meta?.total ?? 0) / PAGE_SIZE));
  const setFilter = (name, value) => { setLoading(true); setFilters(current => ({ ...current, [name]: value })); setPage(1); };

  return <Page>
    <PageHeader eyebrow="Tournament" title={data?.tournament ?? 'Schedule'} description="Published match schedule · all times in Asia/Manila." />
    <div className="grid min-w-0 gap-2 sm:grid-cols-2 lg:grid-cols-4">
      <select aria-label="Filter by category" className="h-10 min-w-0 rounded-lg border border-border bg-background px-3 text-sm"
        value={filters.categoryId} onChange={event => setFilter('categoryId', event.target.value)}>
        <option value="">All categories</option>
        {(data?.filters?.categories ?? []).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select>
      <select aria-label="Filter by court" className="h-10 min-w-0 rounded-lg border border-border bg-background px-3 text-sm"
        value={filters.courtId} onChange={event => setFilter('courtId', event.target.value)}>
        <option value="">All courts</option>
        {(data?.filters?.courts ?? []).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select>
      <Input aria-label="Filter by Manila date" type="date" value={filters.date} onChange={event => setFilter('date', event.target.value)} />
      <Input aria-label="Search player or team" placeholder="Player or team" value={filters.q} onChange={event => setFilter('q', event.target.value)} />
    </div>
    {loading ? <p className="text-sm text-muted-foreground" role="status">Loading schedule…</p>
      : error ? <p className="flex flex-wrap items-center gap-2 text-sm text-destructive" role="alert">
        {error}<Button size="sm" variant="outline" onClick={() => { setLoading(true); load(); }}>Retry</Button>
      </p> : matches.length === 0 ? <p className="text-sm text-muted-foreground">No matches for these filters.</p>
        : <div className="space-y-2">
          {matches.map(match => <Card key={match.id}>
            <CardContent className="grid min-w-0 gap-2 p-3 sm:grid-cols-2 sm:p-4">
              {match.sides.map((side, index) => (
                <div key={index} className="min-w-0">
                  <p className="break-words font-semibold text-foreground">{typeof side === 'string' ? side : side.names.join(' / ')}</p>
                  <p className="break-words text-sm text-muted-foreground">Team: {typeof side === 'string' ? 'None' : side.team}</p>
                </div>
              ))}
              <p className="break-words text-sm text-muted-foreground sm:col-span-2">
                {match.scheduledAt ? `${match.court} · ${formatTime(match.scheduledAt)} (Manila)` : 'Time to be announced'}
              </p>
            </CardContent>
          </Card>)}
        </div>}
    {!loading && !error && <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
      <span>Page {page} of {pages} · {data?.meta?.total ?? 0} matches</span>
      <Pager page={page - 1} pageCount={pages} label={`Page ${page} of ${pages}`}
        onPrev={() => { setLoading(true); setPage(value => Math.max(1, value - 1)); }}
        onNext={() => { setLoading(true); setPage(value => Math.min(pages, value + 1)); }} />
    </div>}
  </Page>;
}
