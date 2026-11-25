import InitialsAvatar from '../profile/InitialsAvatar';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../ui/Button';
import Pager from '../shared/Pager';
import StatusPill from '../shared/StatusPill';
import { historyApi } from '../../lib/api';

const PAGE_SIZE = 10;
const manilaDate = value => value ? new Intl.DateTimeFormat('en-PH', { timeZone: 'Asia/Manila', dateStyle: 'medium' }).format(new Date(value)) : '';
const PLACE_TONE = { 1: 'success', 2: 'info', 3: 'warning' };

/** Tournament record: summary plus one paginated card per entry. Public results only for other players. */
export default function PlayerRecord({ playerId = null }) {
  const [page, setPage] = useState(0);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let active = true;
    const params = { page: page + 1, limit: PAGE_SIZE };
    let pending = false;
    const refresh = () => {
      if (pending) return;
      pending = true;
      (playerId ? historyApi.playerRecord(playerId, params) : historyApi.myRecord(params))
      .then(result => { if (active) { setData(result ?? null); setError(''); } })
      .catch(failure => { if (active) setError(failure.message); })
        .finally(() => { pending = false; });
    };
    refresh();
    const timer = window.setInterval(() => { if (!document.hidden) refresh(); }, 5000);
    return () => { active = false; window.clearInterval(timer); };
  }, [playerId, page, reloadKey]);

  if (error) return <p role="alert" className="flex flex-wrap items-center gap-2 text-sm text-destructive">{error}<Button size="sm" variant="outline" onClick={() => setReloadKey(key => key + 1)}>Retry</Button></p>;
  if (!data) return <p role="status" className="text-sm text-muted-foreground">Loading tournament record…</p>;
  const pageCount = Math.max(1, Math.ceil((data.meta?.total ?? 0) / PAGE_SIZE));
  return (
    <div className="space-y-3">
      <div className="flex min-w-0 items-center gap-2"><InitialsAvatar name={data.player.name} /><span className="truncate">{data.player.name}</span></div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[['Tournaments', data.summary.tournaments], ['Entries', data.summary.entries], ['Won', data.summary.wins], ['Lost', data.summary.losses]].map(([label, value]) => (
          <div key={label} className="rounded-[8px] border border-border p-3">
            <p className="text-xs uppercase text-muted-foreground">{label}</p>
            <p className="text-xl font-semibold tabular-nums text-foreground">{value}</p>
          </div>
        ))}
      </div>
      {data.data.length === 0 ? <p className="text-sm text-muted-foreground">{data.player.own ? 'No tournament entries yet.' : 'No public tournament results yet.'}</p>
        : data.data.map((entry, index) => (
          <details key={`${entry.tournament.id}-${entry.category}-${index}`} className="group min-w-0 rounded-[8px] border border-border p-3">
            <summary className="flex min-w-0 cursor-pointer list-none flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
              <span className="min-w-0">
                <span className="line-clamp-2 font-medium sm:line-clamp-1 text-foreground" title={entry.tournament.name}>{entry.tournament.name}</span>
                <span className="block text-xs text-muted-foreground sm:truncate" title={entry.category}>
                  {entry.category}{entry.partner ? ` · with ${entry.partner}` : ''} · {entry.team} · {manilaDate(entry.tournament.startsAt)}
                </span>
              </span>
              <span className="flex shrink-0 flex-wrap items-center gap-1.5">
                {entry.placement && <StatusPill tone={PLACE_TONE[entry.placement.rank] ?? 'neutral'}>{entry.placement.label}</StatusPill>}
                {entry.status && entry.status !== 'active' && <StatusPill tone="neutral">{entry.status}</StatusPill>}
                <span className="text-sm tabular-nums text-muted-foreground">{entry.wins}W {entry.losses}L</span>
              </span>
            </summary>
            <ul className="mt-3 space-y-1.5 text-sm">
              {entry.matches.length === 0 ? <li className="text-muted-foreground">No finished matches.</li> : entry.matches.map((match, matchIndex) => (
                <li key={matchIndex} className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span className={`w-5 font-semibold ${match.result === 'W' ? 'text-brand-accent' : 'text-destructive'}`}>{match.result}</span>
                  <span className="min-w-0 flex-1 truncate" title={`${match.round} · vs ${match.opponent?.name ?? 'TBD'}`}>
                    {match.round}{match.gameNumber ? ` (G${match.gameNumber})` : ''} · vs {match.opponent?.name ?? 'TBD'}
                  </span>
                  <span className="font-mono text-xs tabular-nums text-muted-foreground">
                    {match.games.length ? match.games.join(', ') : (match.outcomeType ?? '').replace('_', ' ').toLowerCase()}
                  </span>
                </li>
              ))}
            </ul>
            {entry.tournament.status === 'completed' && (
              <Link to={`/player/history/${entry.tournament.id}`} className="mt-2 inline-block text-sm font-medium text-brand-accent hover:underline">Open tournament results</Link>
            )}
          </details>
        ))}
      {(data.meta?.total ?? 0) > PAGE_SIZE && (
        <div className="flex justify-end">
          <Pager page={page} pageCount={pageCount} label={`Page ${page + 1} of ${pageCount} · ${data.meta.total} entries`}
            onPrev={() => setPage(value => Math.max(0, value - 1))} onNext={() => setPage(value => Math.min(pageCount - 1, value + 1))} />
        </div>
      )}
    </div>
  );
}
