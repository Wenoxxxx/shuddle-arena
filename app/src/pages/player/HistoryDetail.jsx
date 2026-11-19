import InitialsAvatar from '../../components/profile/InitialsAvatar';
import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Button } from '../../components/ui/Button';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import Pager from '../../components/shared/Pager';
import SubTabs, { useTabParam } from '../../components/shared/SubTabs';
import {
  BracketSection, Placements, ResultsState, StandingsTables, useCategoryResults,
} from '../../components/tournament/CategoryResults';
import { historyApi } from '../../lib/api';

const PAGE_SIZE = 20;
const manilaDate = value => value ? new Intl.DateTimeFormat('en-PH', { timeZone: 'Asia/Manila', dateStyle: 'medium' }).format(new Date(value)) : '';

function MatchResults({ tournamentId, categoryId }) {
  const [page, setPage] = useState(0);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  useEffect(() => {
    let active = true;
    historyApi.matches(tournamentId, categoryId, { page: page + 1, limit: PAGE_SIZE })
      .then(result => { if (active) { setData(result); setError(''); } })
      .catch(failure => { if (active) setError(failure.message); });
    return () => { active = false; };
  }, [tournamentId, categoryId, page, reloadKey]);
  if (error) return <p role="alert" className="flex flex-wrap items-center gap-2 text-sm text-destructive">{error}<Button size="sm" variant="outline" onClick={() => setReloadKey(value => value + 1)}>Retry</Button></p>;
  if (!data) return <p role="status" className="text-sm text-muted-foreground">Loading match results…</p>;
  if (!data.data.length) return <p className="text-sm text-muted-foreground">No finished matches.</p>;
  const pageCount = Math.max(1, Math.ceil(data.meta.total / PAGE_SIZE));
  return (
    <div className="space-y-2">
      {data.data.map((match, index) => (
        <div key={index} className="min-w-0 rounded-xl border border-border p-3">
          <p className="text-xs text-muted-foreground">{match.round}{match.gameNumber ? ` · G${match.gameNumber}` : ''}{match.outcomeType && match.outcomeType !== 'NORMAL' ? ` · ${match.outcomeType.replace('_', ' ').toLowerCase()}` : ''}</p>
          {match.sides.map((side, sideIndex) => (
            <div key={sideIndex} className="flex min-w-0 items-center justify-between gap-3">
              <span className={`min-w-0 truncate text-sm ${side.winner ? 'font-semibold text-foreground' : 'text-muted-foreground'}`} title={`${side.name} · ${side.team}`}>
                <InitialsAvatar name={side.name} /> {side.name} <span className="text-xs text-muted-foreground">· {side.team}</span>
              </span>
              <span className="shrink-0 font-mono text-sm tabular-nums">{match.games.map(game => (sideIndex === 0 ? game.a : game.b)).join('  ')}</span>
            </div>
          ))}
        </div>
      ))}
      {data.meta.total > PAGE_SIZE && (
        <div className="flex justify-end">
          <Pager page={page} pageCount={pageCount} label={`Page ${page + 1} of ${pageCount} · ${data.meta.total} matches`}
            onPrev={() => setPage(value => Math.max(0, value - 1))} onNext={() => setPage(value => Math.min(pageCount - 1, value + 1))} />
        </div>
      )}
    </div>
  );
}

export default function HistoryDetail() {
  const { id } = useParams();
  const [search, setSearch] = useSearchParams();
  const [tab, setTab] = useTabParam('tab', 'results');
  const [detail, setDetail] = useState(null);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const categoryId = search.get('category') || detail?.categories[0]?.id || '';
  const results = useCategoryResults(id, categoryId, { poll: false });

  useEffect(() => {
    let active = true;
    historyApi.detail(id)
      .then(result => { if (active) { setDetail(result?.data ?? null); setError(''); } })
      .catch(failure => { if (active) setError(failure.message); });
    return () => { active = false; };
  }, [id, reloadKey]);

  if (error) return <Page><p role="alert" className="flex flex-wrap items-center gap-2 text-sm text-destructive">{error}<Button size="sm" variant="outline" onClick={() => setReloadKey(key => key + 1)}>Retry</Button></p></Page>;
  if (!detail) return <Page><p role="status" className="text-sm text-muted-foreground">Loading tournament…</p></Page>;
  const hasBrackets = (results.data?.brackets.length ?? 0) > 0;
  const hasKnockout = (results.data?.knockout.rounds.length ?? 0) > 0;
  const tabs = [
    { value: 'results', label: 'Placements' },
    ...(hasBrackets ? [{ value: 'standings', label: 'Standings' }] : []),
    ...(hasKnockout ? [{ value: 'bracket', label: 'Bracket' }] : []),
    { value: 'matches', label: 'Match results' },
  ];
  const activeTab = tabs.some(item => item.value === tab) ? tab : 'results';

  return (
    <Page>
      <PageHeader eyebrow={`Edition ${detail.tournament.edition}`} title={detail.tournament.name}
        description={[detail.tournament.venue, `${manilaDate(detail.tournament.startsAt)} – ${manilaDate(detail.tournament.endsAt)}`].filter(Boolean).join(' · ')} />
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <Link to="/player/history" className="font-medium text-brand-accent hover:underline">All history</Link>
        {detail.editions.length > 1 && detail.editions.map(edition => edition.current
          ? <span key={edition.id} className="font-semibold text-foreground">Edition {edition.edition}</span>
          : edition.status === 'completed'
            ? <Link key={edition.id} to={`/player/history/${edition.id}`} className="text-brand-accent hover:underline">Edition {edition.edition}</Link>
            : <span key={edition.id} className="text-muted-foreground">Edition {edition.edition} ({edition.status})</span>)}
      </div>
      {detail.categories.length === 0 ? <p className="text-sm text-muted-foreground">No categories with a locked draw.</p> : (
        <>
          <label className="grid max-w-md min-w-0 gap-1 text-sm font-medium">Category
            <select className="h-10 min-w-0 rounded-lg border border-border bg-background px-3 text-sm" value={categoryId}
              onChange={event => setSearch(previous => { const next = new URLSearchParams(previous); next.set('category', event.target.value); return next; }, { replace: true })}>
              {detail.categories.map(category => <option key={category.id} value={category.id}>{category.label}{category.champion ? ` · ${category.champion.name}` : ''}</option>)}
            </select>
          </label>
          <SubTabs tabs={tabs} value={activeTab} onChange={setTab} label="Result sections" />
          {activeTab === 'matches' ? <MatchResults key={categoryId} tournamentId={id} categoryId={categoryId} /> : (
            <ResultsState loading={results.loading && !results.data} error={!results.data ? results.error : ''} onRetry={results.reload}>
              {activeTab === 'results' && <Placements placements={results.data?.placements} format={results.data?.category.format} />}
              {activeTab === 'standings' && <StandingsTables brackets={results.data?.brackets} qualifyPerGroup={results.data?.category.qualifyPerGroup} showQualify={results.data?.category.format === 'group_then_knockout'} />}
              {activeTab === 'bracket' && <BracketSection data={results.data} />}
            </ResultsState>
          )}
        </>
      )}
    </Page>
  );
}
