import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import MatchCard from '../../components/tournament/MatchCard';
import { getNextMatch } from '../../lib/next-match';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import { Button } from '../../components/ui/Button';
import { liveScoreApi, entryApi } from '../../lib/api';
import { useLiveScore } from '../../hooks/use-live-score';

function Score({ games, currentGame, status }) {
  return <div className="flex flex-wrap items-center gap-2">
    {games?.map((game, index) => <span key={index} className={`rounded-md px-2 py-1 font-mono text-sm tabular-nums ${index + 1 === currentGame ? 'bg-brand-accent/10 font-bold text-brand-accent' : 'bg-muted text-foreground'}`}>
      {game.a}-{game.b}
    </span>)}
    {status === 'live' && <span className="live-pulse text-xs font-semibold text-destructive">Game {currentGame ?? games?.length ?? 1} · Live</span>}
  </div>;
}

/** Match status, default timer countdown and absent player. Ticks locally; the server is the source of truth. */
function MatchLiveStatus({ match }) {
  const [now, setNow] = useState(() => Date.now());
  const dueAt = match?.defaultDueAt ? new Date(match.defaultDueAt).getTime() : null;
  useEffect(() => {
    if (!dueAt || dueAt <= now) return undefined;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [dueAt]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!match) return null;
  const absentNames = (match.absent ?? []).flat().filter(Boolean);
  const statusText = match.status === 'live' ? `Live · Game ${match.currentGame ?? match.score?.length ?? 1}`
    : match.status === 'scheduled' && dueAt && dueAt > now ? 'Default timer running'
    : match.status === 'scheduled' ? 'Scheduled'
    : match.status === 'completed' ? (match.outcomeType === 'WALKOVER' || match.score?.walkover ? 'Finished · Walkover' : 'Finished')
    : match.status === 'walkover' ? 'Finished · Walkover'
    : match.status ?? '';
  const remaining = dueAt && dueAt > now ? Math.max(0, Math.ceil((dueAt - now) / 1000)) : 0;
  const countdown = remaining > 0
    ? `${String(Math.floor(remaining / 60)).padStart(2, '0')}:${String(remaining % 60).padStart(2, '0')}`
    : null;
  return (
    <div className="space-y-1 text-sm" aria-live="polite">
      <p className="font-medium text-foreground">{statusText}
        {match.gamesWon && <span className="font-normal tabular-nums text-muted-foreground"> · Games {match.gamesWon.A ?? 0}–{match.gamesWon.B ?? 0}</span>}
      </p>
      {countdown && <p className="tabular-nums text-destructive">Default in {countdown}</p>}
      {absentNames.length > 0 && <p className="break-words text-muted-foreground">Absent: {absentNames.join(' · ')}</p>}
    </div>
  );
}

/** Live matches from the tournaments the signed-in player has joined. No filters. */
export default function LiveScoresPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedMatchId = searchParams.get('match');
  const [sections, setSections] = useState([]);
  const [joinedIds, setJoinedIds] = useState([]);
  const [joinedAny, setJoinedAny] = useState(false);
  const [matchDetail, setMatchDetail] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      if (selectedMatchId) {
        const result = await liveScoreApi.match(selectedMatchId);
        setMatchDetail(result?.data ?? null);
      } else {
        const entries = await entryApi.mine();
        const joined = [];
        for (const entry of entries?.data ?? []) {
          if (entry.tournament && !joined.some(tournament => String(tournament._id) === String(entry.tournament._id))) {
            joined.push(entry.tournament);
          }
        }
        setJoinedIds(joined.map(tournament => String(tournament._id)));
        setJoinedAny(joined.length > 0);
        const results = await Promise.all(joined.map(async tournament => ({
          tournament,
          matches: (await liveScoreApi.tournament(tournament._id, { page: 1, limit: 50, status: 'live' }).catch(() => null))?.data ?? [],
        })));
        setSections(results.filter(section => section.matches.length > 0));
        setMatchDetail(null);
      }
      setError('');
    } catch (failure) { setError(failure.message); }
    finally { setLoading(false); }
  }, [selectedMatchId]);

  useEffect(() => {
    const timer = window.setTimeout(() => load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  // Live push: the server emits a snapshot per umpire action. Merge it in place;
  // if the match is new to the list, fall back to one quiet reload.
  const streamParams = useMemo(() => {
    if (selectedMatchId) return { match: [selectedMatchId] };
    if (joinedIds.length) return { tournament: joinedIds };
    return null;
  }, [selectedMatchId, joinedIds]);
  const { failed: streamFailed } = useLiveScore(streamParams, useCallback(data => {
    if (selectedMatchId) {
      setMatchDetail(current => (current && String(current.id) === String(data.id) ? { ...current, ...data } : data));
      return;
    }
    setSections(current => {
      const index = current.findIndex(section => section.matches.some(match => String(match.id) === String(data.id)));
      if (index === -1) {
        load(true);
        return current;
      }
      return current.map((section, i) => (i === index
        ? { ...section, matches: section.matches.map(match => (String(match.id) === String(data.id) ? { ...match, ...data } : match)) }
        : section));
    });
  }, [selectedMatchId, load]));

  const visibleSections = selectedMatchId && matchDetail
    ? [{ tournament: null, matches: [{ ...matchDetail, id: selectedMatchId }] }]
    : sections;
  const visibleCount = visibleSections.reduce((total, section) => total + section.matches.length, 0);

  return <Page className="dashboard-overview">
    <PageHeader eyebrow="Compete" title="Live scores" description="Updates live as the umpire scores." />
    {streamFailed && !error && <p role="status" className="text-sm text-muted-foreground">Live updates paused — reconnecting…</p>}
    {selectedMatchId && <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="text-sm text-muted-foreground">Following one match.</p>
      {matchDetail && <div className="w-full"><MatchLiveStatus match={matchDetail} /></div>}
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
                  <MatchLiveStatus match={match} />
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
