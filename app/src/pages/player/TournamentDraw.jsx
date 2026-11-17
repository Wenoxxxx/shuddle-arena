import { useEffect, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/card';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import { drawApi } from '../../lib/api';

function PlayerMatch({ match }) {
  return (
    <div className="rounded-xl border border-border bg-muted/20 p-3">
      <p className="text-xs font-semibold text-muted-foreground">{match.matchNumber}</p>
      <p className="mt-2 break-words rounded-lg bg-card px-3 py-2 text-sm text-foreground">{match.labelA}</p>
      <p className="mt-1 break-words rounded-lg bg-card px-3 py-2 text-sm text-foreground">{match.labelB}</p>
    </div>
  );
}

export default function TournamentDraw() {
  const { id } = useParams();
  const [search] = useSearchParams();
  const categoryId = search.get('categoryId') ?? '';
  const [draw, setDraw] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    drawApi.player(id, categoryId)
      .then(drawResult => {
        if (!active) return;
        setDraw(drawResult?.data ?? null);
      })
      .catch(failure => { if (active) setError(failure.message); });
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
  const rounds = useMemo(() => {
    const result = new Map();
    draw?.matches.filter(match => match.stage === 'knockout').forEach(match => {
      if (!result.has(match.round)) result.set(match.round, []);
      result.get(match.round).push(match);
    });
    return [...result.entries()];
  }, [draw]);

  if (error) return <Page><p role="alert" className="text-sm text-muted-foreground">{error}</p></Page>;
  if (!draw) return <Page><p className="text-sm text-muted-foreground">Loading locked draw…</p></Page>;

  return (
    <Page>
      <PageHeader eyebrow="Tournament" title={`${draw.tournamentName} draw`} description={`${draw.category.gender} ${draw.category.type}`} />
      <Link to={`/player/tournaments/${id}`} className="text-sm font-medium text-brand-accent hover:underline">Back to tournament</Link>
      {groups.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-display text-xl font-semibold text-foreground">Groups</h2>
          <div className="grid gap-4 lg:grid-cols-2">
            {groups.map(([group, matches]) => (
              <Card key={group} className="border-0 bg-card shadow-sm">
                <CardHeader><CardTitle className="font-display text-lg">Group {group}</CardTitle></CardHeader>
                <CardContent className="grid gap-3 sm:grid-cols-2">{matches.map(match => <PlayerMatch key={`${group}-${match.roundNo}-${match.position}`} match={match} />)}</CardContent>
              </Card>
            ))}
          </div>
        </section>
      )}
      {rounds.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-display text-xl font-semibold text-foreground">Knockout</h2>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {rounds.map(([round, matches]) => (
              <Card key={round} className="border-0 bg-card shadow-sm">
                <CardHeader><CardTitle className="font-display text-lg">{round}</CardTitle></CardHeader>
                <CardContent className="space-y-3">{matches.map(match => <PlayerMatch key={`${match.roundNo}-${match.position}`} match={match} />)}</CardContent>
              </Card>
            ))}
          </div>
        </section>
      )}
      {!groups.length && !rounds.length && <p className="text-sm text-muted-foreground">No matches in this draw.</p>}
    </Page>
  );
}
