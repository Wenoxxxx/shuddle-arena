import { ArrowLeft, Users } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import { FormSelect } from '../../components/ui/FormSelect';
import DataTable from '../../components/shared/DataTable';
import FilterChips from '../../components/shared/FilterChips';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import Pager from '../../components/shared/Pager';
import SearchInput from '../../components/shared/SearchInput';
import { paymentApi, tournamentApi } from '../../lib/api';
import { categoryLabel } from '../../lib/registrations';

const PAGE_SIZE = 20;

const fmt = value => new Date(value).toLocaleString('en-PH', {
  month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Manila',
});

export default function OfficialPlayersPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [rows, setRows] = useState(null);
  const [meta, setMeta] = useState(null);
  const [categories, setCategories] = useState([]);
  const [error, setError] = useState('');
  const [paidOnly, setPaidOnly] = useState(false);
  const [categoryId, setCategoryId] = useState('');
  const [query, setQuery] = useState('');
  const [tournamentName, setTournamentName] = useState('');
  const [page, setPage] = useState(0);

  useEffect(() => {
    let active = true;
    tournamentApi.categories(id)
      .then(res => { if (active) setCategories(res?.data ?? []); })
      .catch(() => {});
    return () => { active = false; };
  }, [id]);

  useEffect(() => {
    let active = true;
    const params = {
      ...(paidOnly ? { paid: 'true' } : {}),
      ...(categoryId ? { categoryId } : {}),
      ...(query.trim() ? { q: query.trim() } : {}),
    };
    paymentApi.officialPlayers(id, params)
      .then(res => {
        if (!active) return;
        setRows(res?.data ?? []);
        setMeta(res?.meta ?? null);
        setError('');
      })
      .catch(failure => { if (active) setError(failure.message); });
    return () => { active = false; };
  }, [id, paidOnly, categoryId, query]);

  useEffect(() => {
    let active = true;
    tournamentApi.get(id)
      .then(res => { if (active) setTournamentName(res?.data?.name ?? ''); })
      .catch(() => {});
    return () => { active = false; };
  }, [id]);

  const categoryOptions = useMemo(() => [
    { value: '', label: 'All categories' },
    ...categories.map(category => ({ value: String(category._id), label: categoryLabel(category) })),
  ], [categories]);

  const pageCount = Math.max(1, Math.ceil((rows?.length ?? 0) / PAGE_SIZE));
  const safePage = Math.min(page, pageCount - 1);
  const pageRows = (rows ?? []).slice(safePage * PAGE_SIZE, safePage * PAGE_SIZE + PAGE_SIZE);

  return (
    <Page>
      <Button variant="link" size="sm" className="h-auto w-fit p-0 text-brand-accent" onClick={() => navigate(`/player/tournaments/${id}`)}>
        <ArrowLeft size={14} /> Back to tournament
      </Button>
      <PageHeader
        eyebrow={tournamentName || 'Tournament'}
        title="Official players"
        description="Players and pairs entered in this tournament, with their category and team."
      />

      {error && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</p>}

      {rows !== null && meta && meta.visible === false ? (
        <Card className="border-0 bg-card shadow-sm">
          <CardContent className="py-12 text-center">
            <Users className="mx-auto text-muted-foreground" size={28} />
            <p className="mt-3 text-sm text-muted-foreground">
              {meta.visibleFrom
                ? `The official players list will be published on ${fmt(meta.visibleFrom)}.`
                : 'The official players list has not been published yet.'}
            </p>
          </CardContent>
        </Card>
      ) : (
        <Card className="border-0 bg-card shadow-sm">
          <CardHeader>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <CardTitle className="font-display text-xl text-foreground">Players</CardTitle>
              <SearchInput placeholder="Search player, team, or category" value={query} onChange={event => { setQuery(event.target.value); setPage(0); }} />
            </div>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <FilterChips
                options={['All entries', 'Paid entries']}
                active={paidOnly ? 1 : 0}
                onChange={index => { setPaidOnly(index === 1); setPage(0); }}
              />
              <div className="w-full sm:w-64">
                <FormSelect label="Category" value={categoryId} onValueChange={value => { setCategoryId(value); setPage(0); }} options={categoryOptions} />
              </div>
            </div>
            <CardDescription>
              {rows === null
                ? 'Loading…'
                : `${rows.length} ${paidOnly ? 'paid ' : ''}${rows.length === 1 ? 'entry' : 'entries'} · page ${safePage + 1} of ${pageCount}`}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {rows === null ? (
              <p className="py-6 text-sm text-muted-foreground">Loading players…</p>
            ) : rows.length === 0 ? (
              <p className="py-6 text-sm text-muted-foreground">No players match these filters.</p>
            ) : (
              <DataTable headers={['Players', 'Category', 'Team']}>
                {pageRows.map((row, index) => (
                  <tr key={`${row.names}-${index}`} className="align-middle">
                    <td className="max-w-[16rem] px-3 py-3 font-semibold text-foreground break-words">{row.names}</td>
                    <td className="max-w-[12rem] px-3 py-3 text-muted-foreground break-words">{row.category}</td>
                    <td className="max-w-[12rem] px-3 py-3 text-muted-foreground break-words">{row.team}</td>
                  </tr>
                ))}
              </DataTable>
            )}
            {rows !== null && rows.length > PAGE_SIZE && (
              <div className="mt-4 flex justify-end">
                <Pager
                  page={safePage}
                  pageCount={pageCount}
                  label={`Page ${safePage + 1} of ${pageCount}`}
                  onPrev={() => setPage(current => Math.max(0, current - 1))}
                  onNext={() => setPage(current => Math.min(pageCount - 1, current + 1))}
                />
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </Page>
  );
}
