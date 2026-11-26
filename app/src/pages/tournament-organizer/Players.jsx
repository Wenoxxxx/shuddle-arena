import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import Pager from '../../components/shared/Pager';
import SubTabs, { useTabParam } from '../../components/shared/SubTabs';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/badge';
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import { FormSelect } from '../../components/ui/FormSelect';
import { Skeleton } from '../../components/ui/skeleton';
import { TableCell, TableRow } from '../../components/ui/table';
import DataTable from '../../components/shared/DataTable';
import SearchInput from '../../components/shared/SearchInput';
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

  const retryLoad = () => { setLoading(true); setRetry(value => value + 1); };
  const changeCategory = value => { setLoading(true); setCategoryTab(value); setPage(1); };

  return (
    <Page>
      <PageHeader title="Players" description="Active, paid entries in your current tournament." />
      {!current?.tournament && !current?.loading ? (
        <p className="py-8 text-center text-sm text-muted-foreground">Choose a current tournament on the Dashboard to see its players.</p>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>Player directory</CardTitle>
            <CardDescription className="flex flex-wrap items-center gap-2">
              {current?.tournament?.name ?? 'Current tournament'}
              {meta && <Badge variant="secondary" className="tabular-nums">{meta.total.toLocaleString()} entries</Badge>}
            </CardDescription>
            {meta && <CardAction>
              <Pager page={page - 1} pageCount={pageCount} label={`Page ${page} of ${pageCount}`} name="players page"
                onPrev={() => { setLoading(true); setPage(value => Math.max(1, value - 1)); }}
                onNext={() => { setLoading(true); setPage(value => Math.min(pageCount, value + 1)); }} />
            </CardAction>}
          </CardHeader>
          <CardContent className="space-y-4">
            {categoryTabs.length > 4 && (
              <SubTabs tabs={[{ value: 'all', label: 'All categories' }, ...categoryTabs]}
                value={categoryTabs.some(tab => tab.value === categoryTab) || categoryTab === 'all' ? categoryTab : 'all'}
                onChange={changeCategory} label="Player categories" />
            )}
            <div className="flex flex-wrap items-center gap-2">
              <SearchInput label="Search players" placeholder="Search name, team or entry code" type="search" className="flex-1 basis-48 sm:max-w-xs"
                value={search} onChange={event => { setLoading(true); setSearch(event.target.value); setPage(1); }} />
              {categoryTabs.length > 0 && categoryTabs.length <= 4 && (
                <div className="w-full sm:ml-auto sm:w-64">
                  <FormSelect label="Category" value={categoryTab} onValueChange={changeCategory}
                    options={[{ value: 'all', label: 'All categories' }, ...categoryTabs]} />
                </div>
              )}
            </div>
            {error && <p role="alert" className="flex flex-wrap items-center gap-2 text-sm text-destructive">
              {error}<Button size="sm" variant="outline" onClick={retryLoad}>Retry</Button>
            </p>}
            {loading && <span role="status" className="sr-only">Loading players…</span>}
            <DataTable headers={['Entry', 'Category', 'Team', { label: 'Entry code', align: 'right' }]}>
              {loading ? Array.from({ length: 5 }, (_, index) => <TableRow key={index} aria-hidden="true" className="hover:bg-transparent">
                <TableCell className="px-3"><Skeleton className="h-4 w-40" /></TableCell>
                <TableCell className="px-3"><Skeleton className="h-3 w-28" /></TableCell>
                <TableCell className="px-3"><Skeleton className="h-3 w-20" /></TableCell>
                <TableCell className="px-3"><Skeleton className="ml-auto h-3 w-24" /></TableCell>
              </TableRow>) : rows.map(entry => <TableRow key={entry.id} className="hover:bg-brand-accent/5">
                <TableCell className="px-3 whitespace-normal">
                  <p className="break-words text-sm font-semibold text-card-foreground">{entry.names.join(' / ')}</p>
                  {entry.group && <p className="text-xs text-muted-foreground">{entry.group}</p>}
                </TableCell>
                <TableCell className="px-3 whitespace-normal text-sm text-muted-foreground">{entry.category}</TableCell>
                <TableCell className="px-3 whitespace-normal text-sm text-muted-foreground">{entry.team}</TableCell>
                <TableCell className="px-3 text-right font-mono text-xs text-foreground">{entry.entryCode}</TableCell>
              </TableRow>)}
            </DataTable>
            {!loading && rows.length === 0 && <p className="py-8 text-center text-sm text-muted-foreground">No active, paid entries found.</p>}
          </CardContent>
        </Card>
      )}
    </Page>
  );
}
