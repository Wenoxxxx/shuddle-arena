import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import Pager from '../../components/shared/Pager';
import { Button } from '../../components/ui/Button';
import { Card, CardContent } from '../../components/ui/card';
import { tournamentApi, liveScoreApi } from '../../lib/api';

const PAGE_SIZE = 20;
const manilaTime = value => value ? new Intl.DateTimeFormat('en-PH', {
  timeZone: 'Asia/Manila', dateStyle: 'medium', timeStyle: 'short',
}).format(new Date(value)) : '—';

function Score({ games, currentGame, status }) {
  return <div className="flex flex-wrap items-center gap-2">
    {games?.map((game, index) => <span key={index} className={`rounded-md px-2 py-1 font-mono text-sm tabular-nums ${index + 1 === currentGame ? 'bg-brand-accent/10 font-bold text-brand-accent' : 'bg-muted text-foreground'}`}>
      {game.a}-{game.b}
    </span>)}
    {status === 'live' && <span className="text-xs font-semibold text-destructive">Game {currentGame ?? games?.length ?? 1} · Live</span>}
  </div>;
}

export default function LiveScoresPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedMatchId = searchParams.get('match');
  const [tournaments, setTournaments] = useState([]);
  const [tournamentId, setTournamentId] = useState('');
  const [status, setStatus] = useState('live');
  const [page, setPage] = useState(1);
  const [matches, setMatches] = useState([]);
  const [matchDetail, setMatchDetail] = useState(null);
  const [meta, setMeta] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    tournamentApi.list({ page: 1, limit: 100 }).then(result => {
      if (!active) return;
      const items = (result?.data ?? []).filter(tournament => tournament.schedulePublishedAt);
      setTournaments(items);
      setTournamentId(current => items.some(item => String(item._id) === String(current)) ? current : items[0]?._id ?? '');
    }).catch(failure => { if (active) setError(failure.message); });
    return () => { active = false; };
  }, []);

  const load = useCallback(async () => {
    if (!selectedMatchId && !tournamentId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      if (selectedMatchId) {
        const result = await liveScoreApi.match(selectedMatchId);
        setMatchDetail(result?.data ?? null);
      } else {
        const result = await liveScoreApi.tournament(tournamentId, {
          page, limit: PAGE_SIZE, ...(status ? { status } : {}),
        });
        setMatches(result?.data ?? []);
        setMeta(result?.meta ?? null);
        setMatchDetail(null);
      }
      setError('');
    } catch (failure) { setError(failure.message); }
    finally { setLoading(false); }
  }, [selectedMatchId, tournamentId, page, status]);

  useEffect(() => {
    const timer = window.setTimeout(load, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  useEffect(() => {
    const timer = window.setInterval(load, 3000);
    return () => window.clearInterval(timer);
  }, [load]);

  const visibleMatches = selectedMatchId && matchDetail
    ? [{ ...matchDetail, id: selectedMatchId }]
    : matches;
  const pages = Math.max(1, Math.ceil((meta?.total ?? 0) / PAGE_SIZE));

  return <Page>
    <PageHeader eyebrow="Compete" title="Live scores" description="Published tournament scores refresh every three seconds." />
    {selectedMatchId ? <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="text-sm text-muted-foreground">Following one match.</p>
      {matchDetail?.serve && <p className="w-full text-sm font-semibold" aria-live="polite">
        Call {matchDetail.serve.call} · Side {matchDetail.serve.side} serving{matchDetail.serve.serverNumber ? ` · Server ${matchDetail.serve.serverNumber}` : ''}
      </p>}
      <Button size="sm" variant="outline" onClick={() => { setSearchParams({}); setPage(1); }}>Back to tournament</Button>
    </div> : <div className="grid gap-2 sm:grid-cols-2">
      <label className="grid gap-1 text-sm font-medium">Tournament
        <select className="h-10 min-w-0 rounded-lg border border-border bg-background px-3"
          value={tournamentId} onChange={event => { setTournamentId(event.target.value); setPage(1); }}>
          {tournaments.map(tournament => <option key={tournament._id} value={tournament._id}>{tournament.name}</option>)}
        </select>
      </label>
      <label className="grid gap-1 text-sm font-medium">Match status
        <select className="h-10 min-w-0 rounded-lg border border-border bg-background px-3"
          value={status} onChange={event => { setStatus(event.target.value); setPage(1); }}>
          <option value="live">Live</option><option value="scheduled">Scheduled</option>
          <option value="completed">Completed</option><option value="">All</option>
        </select>
      </label>
    </div>}
    {error && <p className="flex flex-wrap items-center gap-2 text-sm text-destructive" role="alert">
      {error}<Button size="sm" variant="outline" onClick={load}>Retry</Button>
    </p>}
    {loading && !visibleMatches.length ? <p className="text-sm text-muted-foreground" role="status">Loading scores…</p>
      : visibleMatches.length === 0 ? <p className="text-sm text-muted-foreground">No matches for this filter.</p>
        : <div className="space-y-3">
          {visibleMatches.map(match => <Card key={match.id}>
            <CardContent className="space-y-3 p-3 sm:p-4">
              <div className="flex min-w-0 flex-col gap-1 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                  <p className="break-words font-semibold text-foreground">{match.round} · {match.matchNumber}</p>
                  <p className="break-words text-sm text-muted-foreground">{match.sides.map(side => side.names.join(' / ') || 'TBD').join(' vs ')}</p>
                  <p className="break-words text-xs text-muted-foreground">{match.sides.map(side => side.team).join(' · ')} · {match.court} · {manilaTime(match.scheduledAt)} (Manila)</p>
                </div>
                <span className="text-xs font-semibold uppercase text-muted-foreground">{match.status}</span>
              </div>
              <Score games={match.score} currentGame={match.currentGame} status={match.status} />
              {!selectedMatchId && <Link className="text-sm font-medium text-brand-accent hover:underline"
                to={`/player/live?match=${encodeURIComponent(match.id)}`}>Follow match</Link>}
            </CardContent>
          </Card>)}
        </div>}
    {!selectedMatchId && meta && <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
      <span>Page {page} of {pages} · {meta.total} matches</span>
      <Pager page={page - 1} pageCount={pages} label={`Page ${page} of ${pages}`}
        onPrev={() => setPage(value => Math.max(1, value - 1))}
        onNext={() => setPage(value => Math.min(pages, value + 1))} />
    </div>}
  </Page>;
}
