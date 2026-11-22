import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import MatchCard from '../../components/tournament/MatchCard';
import { getNextMatch } from '../../lib/next-match';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import { Button } from '../../components/ui/Button';
import { tournamentApi, liveScoreApi, entryApi } from '../../lib/api';

function Score({ games, currentGame, status }) {
  return <div className="flex flex-wrap items-center gap-2">
    {games?.map((game, index) => <span key={index} className={`rounded-md px-2 py-1 font-mono text-sm tabular-nums ${index + 1 === currentGame ? 'bg-brand-accent/10 font-bold text-brand-accent' : 'bg-muted text-foreground'}`}>
      {game.a}-{game.b}
    </span>)}
    {status === 'live' && <span className="live-pulse text-xs font-semibold text-destructive">Game {currentGame ?? games?.length ?? 1} · Live</span>}
  </div>;
}

/** Live matches from the tournaments the signed-in player has joined. No filters. */
export default function LiveScoresPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedMatchId = searchParams.get('match');
  const [sections, setSections] = useState([]);
  const [joinedAny, setJoinedAny] = useState(false);
  const [matchDetail, setMatchDetail] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      if (selectedMatchId) {
        const result = await liveScoreApi.match(selectedMatchId);
        setMatchDetail(result?.data ?? null);
      } else {
        const entries = await entryApi.mine();
        const ids = [...new Set((entries?.data ?? []).map(entry => String(entry.tournamentId)).filter(Boolean))];
        setJoinedAny(ids.length > 0);
        if (!ids.length) {
          setSections([]);
        } else {
          const listed = await tournamentApi.list({ page: 1, limit: 100 });
          const joined = (listed?.data ?? []).filter(tournament => ids.includes(String(tournament._id)));
          const results = await Promise.all(joined.map(async tournament => ({
            tournament,
            matches: (await liveScoreApi.tournament(tournament._id, { page: 1, limit: 50, status: 'live' }).catch(() => null))?.data ?? [],
          })));
          setSections(results.filter(section => section.matches.length > 0));
        }
        setMatchDetail(null);
      }
      setError('');
    } catch (failure) { setError(failure.message); }
    finally { setLoading(false); }
  }, [selectedMatchId]);

  useEffect(() => {
    const timer = window.setTimeout(load, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  useEffect(() => {
    const timer = window.setInterval(load, 3000);
    return () => window.clearInterval(timer);
  }, [load]);

  const visibleSections = selectedMatchId && matchDetail
    ? [{ tournament: null, matches: [{ ...matchDetail, id: selectedMatchId }] }]
    : sections;
  const visibleCount = visibleSections.reduce((total, section) => total + section.matches.length, 0);

  return <Page className="dashboard-overview">
    <PageHeader eyebrow="Compete" title="Live scores" description="Live matches from the tournaments you joined refresh every three seconds." />
    {selectedMatchId && <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="text-sm text-muted-foreground">Following one match.</p>
      {matchDetail?.serve && <p className="w-full text-sm font-semibold" aria-live="polite">
        Call {matchDetail.serve.call} · Side {matchDetail.serve.side} serving{matchDetail.serve.serverNumber ? ` · Server ${matchDetail.serve.serverNumber}` : ''}
      </p>}
      <Button size="sm" variant="outline" onClick={() => { setSearchParams({}); }}>Back to live scores</Button>
    </div>}
    {error && <p className="flex flex-wrap items-center gap-2 text-sm text-destructive" role="alert">
      {error}<Button size="sm" variant="outline" onClick={load}>Retry</Button>
    </p>}
    {loading && !visibleCount ? <p className="text-sm text-muted-foreground" role="status">Loading scores…</p>
      : visibleCount === 0 ? <p className="text-sm text-muted-foreground">{joinedAny
        ? 'No live matches in your tournaments right now.'
        : <>You haven&apos;t joined a tournament yet. <Link className="font-medium text-brand-accent hover:underline" to="/player/tournaments">Browse tournaments</Link></>}</p>
        : <div className="space-y-6">
          {visibleSections.map(section => <section key={section.tournament?._id ?? 'match'} className="space-y-3">
            {section.tournament && <h2 className="font-display text-lg font-semibold">{section.tournament.name}</h2>}
            {section.matches.map(match => {
              const pool = section.matches;
              return <MatchCard key={match.id} match={{ ...match, scores: match.score ?? [] }} category={match.category} next={getNextMatch(pool, match)}>
                <div className="space-y-2">
                  <Score games={match.score} currentGame={match.currentGame} status={match.status} />
                  {!selectedMatchId && <Link className="text-sm font-medium text-brand-accent hover:underline"
                    to={`/player/live?match=${encodeURIComponent(match.id)}`}>Follow match</Link>}
                </div>
              </MatchCard>;
            })}
          </section>)}
        </div>}
  </Page>;
}
