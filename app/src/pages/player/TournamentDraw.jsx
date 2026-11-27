import { useEffect, useMemo, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { useBack } from '../../hooks/use-back';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/card';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import SubTabs, { useTabParam } from '../../components/shared/SubTabs';
import {
  BracketSection, Placements, ResultsState, StandingsTables, useCategoryResults,
} from '../../components/tournament/CategoryResults';
import { drawApi, pageErrorMessage, resultsApi } from '../../lib/api';

function PlayerMatch({ match }) {
  return (
    <div className="min-w-0 rounded-xl border border-border bg-muted/20 p-3">
      <p className="text-xs font-semibold text-muted-foreground">{match.round} · {match.status}</p>
      <p className="mt-2 truncate rounded-lg bg-card px-3 py-2 text-sm text-foreground" title={match.labelA}>{match.labelA}</p>
      <p className="mt-1 truncate rounded-lg bg-card px-3 py-2 text-sm text-foreground" title={match.labelB}>{match.labelB}</p>
    </div>
  );
}

export default function TournamentDraw() {
  const { id } = useParams();
  const goBack = useBack(`/player/tournaments/${id}`);
  const [search, setSearch] = useSearchParams();
  const categoryId = search.get('categoryId') ?? '';
  const [tab, setTab] = useTabParam('tab', 'standings');
  const [categories, setCategories] = useState([]);
  const [draw, setDraw] = useState(null);
  const [drawError, setDrawError] = useState('');
  const { data, error, loading, reload } = useCategoryResults(id, categoryId);

  useEffect(() => {
    let active = true;
    resultsApi.tournament(id).then(result => { if (active) setCategories(result?.data?.categories ?? []); }).catch(() => {});
    return () => { active = false; };
  }, [id]);

  useEffect(() => {
    let active = true;
    drawApi.player(id, categoryId)
      .then(result => { if (active) setDraw(result?.data ?? null); })
      .catch(failure => { if (active) setDrawError(pageErrorMessage(failure)); });
    return () => { active = false; };
  }, [id, categoryId]);

  const groups = useMemo(() => {
    const result = new Map();
    draw?.matches.filter(match => match.stage === 'group').forEach(match => {
      if (!result.has(match.groupKey)) result.set(match.groupKey, []);
      result.get(match.groupKey).push(match);
    });
    return [...result.entries()];
  }, [draw]);

  const hasBrackets = (data?.brackets.length ?? 0) > 0;
  const hasKnockout = (data?.knockout.rounds.length ?? 0) > 0;
  const tabs = [
    ...(hasBrackets || !data ? [{ value: 'standings', label: 'Standings' }] : []),
    ...(hasKnockout || !data ? [{ value: 'bracket', label: 'Bracket' }] : []),
    ...(groups.length ? [{ value: 'matches', label: 'Bracket matches' }] : []),
    { value: 'results', label: 'Results' },
  ];
  const activeTab = tabs.some(item => item.value === tab) ? tab : tabs[0].value;

  return (
    <Page>
      <PageHeader title={data?.tournament.name ?? 'Standings and bracket'} description={data?.category.label ?? ''} />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <button type="button" onClick={goBack} className="text-sm font-medium text-brand-accent hover:underline">Back to tournament</button>
        {categories.length > 1 && (
          <label className="grid min-w-0 gap-1 text-sm font-medium">Category
            <select className="h-10 min-w-0 max-w-full rounded-lg border border-border bg-background px-3 text-sm" value={categoryId}
              onChange={event => setSearch(previous => {
                const next = new URLSearchParams(previous);
                next.set('categoryId', event.target.value);
                return next;
              }, { replace: true })}>
              {categories.map(category => <option key={category.id} value={category.id}>{category.label}</option>)}
            </select>
          </label>
        )}
      </div>
      <SubTabs tabs={tabs} value={activeTab} onChange={setTab} label="Category sections" />
      <ResultsState loading={loading && !data} error={!data ? error : ''} onRetry={reload}>
        {activeTab === 'standings' && <StandingsTables brackets={data?.brackets} qualifyPerGroup={data?.category.qualifyPerGroup} showQualify={data?.category.format === 'group_then_knockout'} />}
        {activeTab === 'bracket' && <BracketSection data={data} liveLink />}
        {activeTab === 'results' && <Placements placements={data?.placements} format={data?.category.format} />}
        {activeTab === 'matches' && (drawError
          ? <p role="alert" className="text-sm text-destructive">{drawError}</p>
          : <div className="grid gap-4 lg:grid-cols-2">
            {groups.map(([group, matches]) => (
              <Card key={group} className="min-w-0 border-0 bg-card shadow-sm">
                <CardHeader><CardTitle className="font-display text-lg">Bracket {group}</CardTitle></CardHeader>
                <CardContent className="grid gap-3 sm:grid-cols-2">{matches.map(match => <PlayerMatch key={`${group}-${match.roundNo}-${match.position}`} match={match} />)}</CardContent>
              </Card>
            ))}
          </div>)}
      </ResultsState>
    </Page>
  );
}
