import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import Pager from '../../components/shared/Pager';
import SubTabs, { useTabParam } from '../../components/shared/SubTabs';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/input';
import { tournamentApi, organizerPlayersApi } from '../../lib/api';
import { useCurrentTournament } from '../../app/current-tournament';

const PAGE_SIZE = 20;
const categoryName = category => [
  { mens: "Men's", womens: "Women's", mixed: 'Mixed' }[category.gender],
  category.type === 'doubles' ? 'Doubles' : 'Singles',
  category.ageGroup, category.levelLabel,
].filter(Boolean).join(' · ');

export default function PlayersPage() {
  const current = useCurrentTournament();
  const tournamentId = current?.tournament?.id ?? '';
  const [categories, setCategories] = useState([]);
  const [rows, setRows] = useState([]);
  const [meta, setMeta] = useState(null);
  const [categoryTab, setCategoryTab] = useTabParam('category', 'all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (!tournamentId) return undefined;
    let active = true;
    async function load() {
      setLoading(true);
      try {
        const result = await tournamentApi.categories(tournamentId);
        if (active) setCategories(result?.data ?? []);
      } catch (failure) {
        if (active) toast.error(failure.message);
      }
    }
    void load();
    return () => { active = false; };
  }, [tournamentId]);

  useEffect(() => {
    if (!tournamentId) return undefined;
    let active = true;
    const timer = window.setTimeout(() => {
      organizerPlayersApi.list({
        tournamentId, page, limit: PAGE_SIZE,
        ...(categoryTab !== 'all' ? { categoryId: categoryTab } : {}),
        ...(search.trim() ? { q: search.trim() } : {}),
      }).then(result => {
        if (!active) return;
        setRows(result?.data ?? []);
        setMeta(result?.meta ?? null);
        setError('');
      }).catch(failure => {
        if (!active) return;
        setError(failure.message);
        setRows([]);
      }).finally(() => { if (active) setLoading(false); });
    }, search ? 250 : 0);
    return () => { active = false; window.clearTimeout(timer); };
  }, [tournamentId, categoryTab, page, search, retry]);

  const categoryTabs = useMemo(() => categories.map(category => ({
    value: String(category._id), label: categoryName(category),
  })), [categories]);
  const pageCount = Math.max(1, Math.ceil((meta?.total ?? 0) / PAGE_SIZE));

  return (
    <Page>
      <PageHeader eyebrow="People" title="Players" description="Active, paid entries in your current tournament." />
      {!current?.tournament && !current?.loading ? (
        <p className="text-sm text-muted-foreground">Choose a current tournament in Settings to see its players.</p>
      ) : loading && !categories.length ? (
        <p className="text-sm text-muted-foreground" role="status">Loading players…</p>
      ) : error && !rows.length ? (
        <p className="flex flex-wrap items-center gap-2 text-sm text-destructive" role="alert">
          {error}<Button size="sm" variant="outline" onClick={() => { setLoading(true); setRetry(value => value + 1); }}>Retry</Button>
        </p>
      ) : (
        <div className="space-y-4">
          {categoryTabs.length > 4 ? (
            <SubTabs tabs={[{ value: 'all', label: 'All categories' }, ...categoryTabs]}
              value={categoryTabs.some(tab => tab.value === categoryTab) || categoryTab === 'all' ? categoryTab : 'all'}
              onChange={value => { setLoading(true); setCategoryTab(value); setPage(1); }} label="Player categories" />
          ) : categoryTabs.length > 0 ? (
            <label className="grid max-w-xl gap-1.5 text-sm font-medium text-foreground">
              Category
              <select className="h-10 min-w-0 rounded-lg border border-border bg-background px-3 text-sm"
                value={categoryTab} onChange={event => { setLoading(true); setCategoryTab(event.target.value); setPage(1); }}>
                <option value="all">All categories</option>
                {categoryTabs.map(tab => <option key={tab.value} value={tab.value}>{tab.label}</option>)}
              </select>
            </label>
          ) : null}
          <Input aria-label="Search players" placeholder="Search name, team or entry code"
            value={search} onChange={event => { setLoading(true); setSearch(event.target.value); setPage(1); }} />
          {current?.tournament && <p className="text-sm text-muted-foreground">{current.tournament.name}</p>}
          {error && <p className="flex flex-wrap items-center gap-2 text-sm text-destructive" role="alert">
            {error}<Button size="sm" variant="outline" onClick={() => { setLoading(true); setRetry(value => value + 1); }}>Retry</Button>
          </p>}
          {loading ? <p className="text-sm text-muted-foreground" role="status">Loading players…</p>
            : rows.length === 0 ? <p className="text-sm text-muted-foreground">No active, paid entries found.</p>
              : (
                <>
                  <div className="space-y-2">
                    {rows.map(entry => (
                      <article key={entry.id} className="min-w-0 rounded-xl border border-border bg-card p-3 sm:p-4">
                        <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                          <div className="min-w-0">
                            <p className="break-words font-semibold text-foreground">{entry.names.join(' / ')}</p>
                            <p className="break-words text-sm text-muted-foreground">{entry.category} · Team: {entry.team}</p>
                          </div>
                          <div className="shrink-0 text-sm sm:text-right">
                            <p className="break-all font-mono text-foreground">{entry.entryCode}</p>
                            {entry.group && <p className="text-muted-foreground">{entry.group}</p>}
                          </div>
                        </div>
                      </article>
                    ))}
                  </div>
                  {meta && <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
                    <span>Page {page} of {pageCount} · {meta.total} entries</span>
                    <Pager page={page - 1} pageCount={pageCount} label={`Page ${page} of ${pageCount}`}
                      onPrev={() => { setLoading(true); setPage(value => Math.max(1, value - 1)); }}
                      onNext={() => { setLoading(true); setPage(value => Math.min(pageCount, value + 1)); }} />
                  </div>}
                </>
              )}
        </div>
      )}
    </Page>
  );
}
