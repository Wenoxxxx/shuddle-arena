import { useEffect, useState } from 'react';

/** Match status, default timer countdown and absent player. Ticks locally; the server is the source of truth. */
export default function MatchLiveStatus({ match }) {
  const [now, setNow] = useState(() => Date.now());
  const dueAt = match?.defaultDueAt ? new Date(match.defaultDueAt).getTime() : null;
  useEffect(() => {
    if (!dueAt || dueAt <= now) return undefined;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dueAt]);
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
  const promptText = match.prompt === 'interval' ? 'Interval'
    : match.prompt === 'change_ends' ? 'Change ends'
    : match.prompt === 'next_game' ? 'Break between games'
    : match.prompt === 'match_complete' ? 'Match finished'
    : null;
  return (
    <div className="space-y-1 text-sm" aria-live="polite">
      <p className="font-medium text-foreground">{statusText}
        {match.gamesWon && <span className="font-normal tabular-nums text-muted-foreground"> · Games {match.gamesWon.A ?? 0}–{match.gamesWon.B ?? 0}</span>}
      </p>
      {countdown && <p className="tabular-nums text-destructive">Default in {countdown}</p>}
      {promptText && <p className="font-medium text-amber-700">{promptText}</p>}
      {match.serve?.side && match.status === 'live' && (
        <p className="break-words text-muted-foreground">Serving: {match.serve.server ?? `Side ${match.serve.side}`} (side {match.serve.side})</p>
      )}
      {absentNames.length > 0 && <p className="break-words text-muted-foreground">Absent: {absentNames.join(' · ')}</p>}
    </div>
  );
}
