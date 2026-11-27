/* eslint-disable react-refresh/only-export-components */
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Medal, X } from 'lucide-react';
import { Button } from '../ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/card';
import { resultsApi } from '../../lib/api';
import MatchCard from './MatchCard';
import SpiderBracket from './SpiderBracket';

const REFRESH_MS = 3000;

const manilaTime = value => value ? new Intl.DateTimeFormat('en-PH', {
  timeZone: 'Asia/Manila', dateStyle: 'medium', timeStyle: 'short',
}).format(new Date(value)) : null;

/** Category standings, bracket and placements; refreshes every 3 seconds like Live scores. */
export function useCategoryResults(tournamentId, categoryId, { poll = true, source = resultsApi.category } = {}) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!tournamentId || !categoryId) return;
    try {
      const result = await source(tournamentId, categoryId);
      setData(result?.data ?? null);
      setError('');
    } catch (failure) {
      setError(failure.message);
    } finally {
      setLoading(false);
    }
  }, [tournamentId, categoryId, source]);

  useEffect(() => {
    const first = window.setTimeout(load, 0);
    if (!poll) return () => window.clearTimeout(first);
    const timer = window.setInterval(() => { if (!document.hidden) load(); }, REFRESH_MS);
    return () => { window.clearTimeout(first); window.clearInterval(timer); };
  }, [load, poll]);

  return { data, error, loading, reload: load };
}

export function ResultsState({ loading, error, onRetry, children }) {
  if (error) {
    return <p role="alert" className="flex flex-wrap items-center gap-2 text-sm text-destructive">
      {error}{onRetry && <Button size="sm" variant="outline" onClick={onRetry}>Retry</Button>}
    </p>;
  }
  if (loading) return <p role="status" className="text-sm text-muted-foreground">Loading results…</p>;
  return children;
}

const truncate = 'block max-w-[14rem] truncate';

export function StandingsTables({ brackets = [], qualifyPerGroup = 1, showQualify = true }) {
  if (!brackets.length) return <p className="text-sm text-muted-foreground">This category has no round-robin brackets.</p>;
  return (
    <div className="grid gap-4 xl:grid-cols-2">
      {brackets.map(bracket => (
        <Card key={bracket.key} className="min-w-0 border-0 bg-card shadow-sm">
          <CardHeader className="pb-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle className="font-display text-lg">{bracket.label}</CardTitle>
              <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${bracket.provisional ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300' : 'bg-brand-accent/10 text-brand-accent'}`}>
                {bracket.provisional ? 'Provisional' : 'Final'}
              </span>
            </div>
            {bracket.note && <CardDescription>Some places were {bracket.note}.</CardDescription>}
          </CardHeader>
          <CardContent>
            <div className="w-full min-w-0 overflow-x-auto">
              <table className="w-full min-w-[520px] border-collapse text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs text-muted-foreground">
                    <th className="py-2 pr-2 font-medium">Rank</th>
                    <th className="py-2 pr-2 font-medium">Team</th>
                    <th className="py-2 pr-2 text-right font-medium" title="Matches played" aria-label="Matches played">MP</th>
                    <th className="py-2 pr-2 text-right font-medium" title="Won" aria-label="Won">W</th>
                    <th className="py-2 pr-2 text-right font-medium" title="Lost" aria-label="Lost">L</th>
                    <th className="py-2 pr-2 text-right font-medium" title="Points earned" aria-label="Points earned">PE</th>
                    <th className="py-2 pr-2 text-right font-medium" title="Points lost" aria-label="Points lost">PL</th>
                    <th className="py-2 text-right font-medium" title="Point difference" aria-label="Point difference">PD</th>
                  </tr>
                </thead>
                <tbody>
                  {bracket.standings.map(row => (
                    <tr key={row.entryId ?? row.rank} className={`border-b border-border last:border-0 ${row.mine ? 'bg-brand-accent/5' : ''}`}>
                      <td className="py-2 pr-2 tabular-nums text-muted-foreground">
                        {row.rank}{row.rankedByRegistration && <span title="Ranked by registration order">*</span>}
                      </td>
                      <td className="min-w-0 py-2 pr-2">
                        <span className={`${truncate} font-medium text-foreground`} title={row.name}>
                          {row.name}{row.mine && <span className="ml-1 text-xs text-brand-accent">(you)</span>}
                        </span>
                        <span className={`${truncate} text-xs text-muted-foreground`} title={row.team}>{row.team}</span>
                        {showQualify && row.qualified && <span className="text-xs font-medium text-brand-accent">Qualified · Top {row.rank} of {qualifyPerGroup}</span>}
                      </td>
                      <td className="py-2 pr-2 text-right tabular-nums">{row.played}</td>
                      <td className="py-2 pr-2 text-right tabular-nums">{row.won}</td>
                      <td className="py-2 pr-2 text-right tabular-nums">{row.lost}</td>
                      <td className="py-2 pr-2 text-right tabular-nums">{row.pointsFor}</td>
                      <td className="py-2 pr-2 text-right tabular-nums">{row.pointsAgainst}</td>
                      <td className="py-2 text-right font-medium tabular-nums">{row.pointDifference > 0 ? `+${row.pointDifference}` : row.pointDifference}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {bracket.note && <p className="mt-2 text-xs text-muted-foreground">* {bracket.note}</p>}
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

function Placement({ label, entries }) {
  if (!entries?.length) return null;
  return (
    <div className="min-w-0 rounded-[8px] border border-border p-3">
      <p className="text-xs font-medium uppercase text-muted-foreground">{label}</p>
      {entries.map((entry, index) => (
        <p key={index} className={`${truncate} max-w-full text-sm ${entry.mine ? 'font-semibold text-brand-accent' : 'text-foreground'}`} title={`${entry.name} · ${entry.team}`}>
          {entry.name}{entry.team && entry.team !== 'None' ? ` · ${entry.team}` : ''}
        </p>
      ))}
    </div>
  );
}

export function Placements({ placements, format }) {
  if (!placements) return <p className="text-sm text-muted-foreground">Final placements appear when this category is complete.</p>;
  const roundRobin = format === 'round_robin';
  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <Placement label="Champion" entries={placements.champion ? [placements.champion] : []} />
        <Placement label="Runner-up" entries={placements.runnerUp ? [placements.runnerUp] : []} />
        <Placement label={roundRobin ? 'Third place' : 'Joint third place'} entries={placements.third} />
      </div>
      {roundRobin && placements.order?.length > 3 && (
        <ol className="space-y-1 text-sm">
          {placements.order.slice(3).map(item => (
            <li key={item.rank} className="flex min-w-0 gap-2"><span className="w-6 tabular-nums text-muted-foreground">{item.rank}.</span>
              <span className="min-w-0 truncate" title={item.name}>{item.name}</span></li>
          ))}
        </ol>
      )}
      <p className="flex items-center gap-1 text-xs text-muted-foreground"><Medal size={12} /> Completed {manilaTime(placements.completedAt)} (Manila)</p>
    </div>
  );
}

export function MatchDetail({ match, category, round, onClose, liveLink = false }) {
  if (!match) return null;
  const winnerSide = match.sides.findIndex(side => side.winner);
  const mySide = match.sides.findIndex(side => side.mine);
  const card = {
    ...match,
    matchNumber: match.gameNumber ? `G${match.gameNumber}` : match.matchNumber ?? match.id,
    round,
    scores: match.games ?? [],
    winnerSide: winnerSide < 0 ? null : winnerSide,
    mySide: mySide < 0 ? null : mySide,
    sides: match.sides.map(side => ({ names: [side.label], rosterNames: [side.label], team: side.team })),
  };
  return (
    <Card className="border-brand-accent/30 bg-card shadow-sm">
      <CardHeader className="pb-2">
        <div className="flex items-start justify-between gap-2">
          <CardTitle className="font-display text-base">{match.gameNumber ? `Game G${match.gameNumber}` : 'Bye'} · {match.status}</CardTitle>
          <Button size="icon-xs" variant="ghost" aria-label="Close match details" onClick={onClose}><X size={14} /></Button>
        </div>
        {(match.court || match.scheduledAt) && (
          <CardDescription>{[match.court, manilaTime(match.scheduledAt) && `${manilaTime(match.scheduledAt)} (Manila)`].filter(Boolean).join(' · ')}</CardDescription>
        )}
      </CardHeader>
      <CardContent className="space-y-2">
        <MatchCard match={card} category={category} />
        {match.outcomeType === 'DISQUALIFIED' && <p className="text-xs text-muted-foreground">Outcome: disqualified</p>}
        {liveLink && ['live', 'scheduled'].includes(match.status) && match.sides.every(side => side.name) && (
          <Link className="text-sm font-medium text-brand-accent hover:underline" to={`/player/live?match=${encodeURIComponent(match.id)}`}>Follow live score</Link>
        )}
      </CardContent>
    </Card>
  );
}

/** Bracket with tap-to-open match details. */
export function BracketSection({ data, liveLink = false }) {
  const [selectedId, setSelectedId] = useState(null);
  const rounds = data?.knockout.rounds ?? [];
  const selectedRound = rounds.find(round => round.matches.some(match => match.id === selectedId)) ?? null;
  const selected = selectedRound?.matches.find(match => match.id === selectedId) ?? null;
  return (
    <div className="space-y-3">
      <SpiderBracket rounds={rounds} champion={data?.knockout.champion}
        title={`${data?.tournament.name ?? ''} ${data?.category.label ?? ''}`} onSelect={match => setSelectedId(match.id)} />
      <MatchDetail match={selected} category={data?.category.label} round={selectedRound?.name} onClose={() => setSelectedId(null)}
        liveLink={liveLink && data?.tournament.sport !== 'pickleball'} />
    </div>
  );
}
