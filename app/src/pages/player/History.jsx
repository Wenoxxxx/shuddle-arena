import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/card';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import Pager from '../../components/shared/Pager';
import SearchInput from '../../components/shared/SearchInput';
import SubTabs, { useTabParam } from '../../components/shared/SubTabs';
import PlayerRecord from '../../components/tournament/PlayerRecord';
import { historyApi } from '../../lib/api';

const PAGE_SIZE = 10;
const manilaDate = value => value ? new Intl.DateTimeFormat('en-PH', { timeZone: 'Asia/Manila', dateStyle: 'medium' }).format(new Date(value)) : '';
const YEARS = Array.from({ length: 6 }, (_, index) => new Date().getFullYear() - index);

function TournamentsList() {
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const [year, setYear] = useState('');
  const [page, setPage] = useState(0);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const timer = setTimeout(() => { setSearch(query.trim()); setPage(0); }, 300);
    return () => clearTimeout(timer);
  }, [query]);
  useEffect(() => {
    let active = true;
    historyApi.list({ page: page + 1, limit: PAGE_SIZE, ...(search ? { q: search } : {}), ...(year ? { year } : {}) })
      .then(result => { if (active) { setData(result); setError(''); } })
      .catch(failure => { if (active) setError(failure.message); });
    return () => { active = false; };
  }, [search, year, page, reloadKey]);

  // Group the page by series so linked editions sit together.
  const groups = useMemo(() => {
    const map = new Map();
    for (const item of data?.data ?? []) {
      if (!map.has(item.series.id)) map.set(item.series.id, { name: item.series.name, items: [] });
      map.get(item.series.id).items.push(item);
    }
    return [...map.values()];
  }, [data]);
  const pageCount = Math.max(1, Math.ceil((data?.meta?.total ?? 0) / PAGE_SIZE));

  return (
    <div className="space-y-4">
      <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_12rem]">
        <SearchInput placeholder="Search tournament or venue" value={query} onChange={event => setQuery(event.target.value)} />
        <select aria-label="Year" className="h-10 min-w-0 rounded-lg border border-border bg-background px-3 text-sm" value={year}
          onChange={event => { setYear(event.target.value); setPage(0); }}>
          <option value="">All years</option>
          {YEARS.map(item => <option key={item} value={item}>{item}</option>)}
        </select>
      </div>
      {error ? <p role="alert" className="flex flex-wrap items-center gap-2 text-sm text-destructive">{error}<Button size="sm" variant="outline" onClick={() => setReloadKey(key => key + 1)}>Retry</Button></p>
        : !data ? <p role="status" className="text-sm text-muted-foreground">Loading tournament history…</p>
          : groups.length === 0 ? <p className="text-sm text-muted-foreground">No completed tournaments match these filters.</p>
            : groups.map(group => (
              <Card key={group.name + group.items[0].id} className="min-w-0 border-0 bg-card shadow-sm">
                <CardHeader className="pb-2">
                  <CardTitle className="line-clamp-2 font-display text-lg" title={group.name}>{group.name}</CardTitle>
                </CardHeader>
                <CardContent className="space-y-2">
                  {group.items.map(item => (
                    <Link key={item.id} to={`/player/history/${item.id}`} className="block min-w-0 rounded-xl border border-border p-3 hover:border-brand-accent/60">
                      <span className="flex min-w-0 flex-wrap items-baseline justify-between gap-2">
                        <span className="line-clamp-2 min-w-0 font-medium sm:line-clamp-1 text-foreground" title={item.name}>{item.name}</span>
                        <span className="shrink-0 text-xs text-muted-foreground">Edition {item.series.edition} · {manilaDate(item.endsAt ?? item.startsAt)}</span>
                      </span>
                      {item.venue && <span className="block truncate text-xs text-muted-foreground" title={item.venue}>{item.venue}</span>}
                      <span className="mt-2 grid gap-1 text-xs sm:grid-cols-2">
                        {item.categories.slice(0, 4).map(category => (
                          <span key={category.label} className="min-w-0 truncate" title={`${category.label}: ${category.champion?.name ?? '—'}`}>
                            <span className="text-muted-foreground">{category.label}:</span> {category.champion?.name ?? '—'}
                          </span>
                        ))}
                      </span>
                    </Link>
                  ))}
                </CardContent>
              </Card>
            ))}
      {data && data.meta.total > PAGE_SIZE && (
        <div className="flex justify-end">
          <Pager page={page} pageCount={pageCount} label={`Page ${page + 1} of ${pageCount} · ${data.meta.total} tournaments`}
            onPrev={() => setPage(value => Math.max(0, value - 1))} onNext={() => setPage(value => Math.min(pageCount - 1, value + 1))} />
        </div>
      )}
    </div>
  );
}

export default function HistoryPage() {
  const [tab, setTab] = useTabParam('tab', 'tournaments');
  return (
    <Page>
      <PageHeader eyebrow="Compete" title="Tournament history" description="Completed tournaments with champions, standings, brackets and scores." />
      <SubTabs tabs={[{ value: 'tournaments', label: 'Tournaments' }, { value: 'record', label: 'My record' }]} value={tab} onChange={setTab} label="History sections" />
      {tab === 'record' ? <PlayerRecord /> : <TournamentsList />}
    </Page>
  );
}
