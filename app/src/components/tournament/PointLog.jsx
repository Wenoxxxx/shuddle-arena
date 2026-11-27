import { useEffect, useState } from 'react';
import { liveScoreApi } from '../../lib/api';

/** Read-only point-by-point log: who scored, who served, score after, time. */
export default function PointLog({ matchId }) {
  const [open, setOpen] = useState(false);
  const [points, setPoints] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!open || points) return undefined;
    let cancelled = false;
    liveScoreApi.pointLog(matchId).then(
      result => { if (!cancelled) setPoints(result?.data?.points ?? []); },
      failure => { if (!cancelled) setError(failure.message); },
    );
    return () => { cancelled = true; };
  }, [open, points, matchId]);
  return (
    <div>
      <button type="button" className="text-xs font-medium text-brand-accent underline-offset-2 hover:underline"
        aria-expanded={open} onClick={() => setOpen(value => !value)}>
        {open ? 'Hide point log' : 'Point log'}
      </button>
      {open && (error ? <p role="alert" className="text-xs text-destructive">{error}</p>
        : points === null ? <p role="status" className="text-xs text-muted-foreground">Loading points…</p>
        : points.length === 0 ? <p className="text-xs text-muted-foreground">No points scored yet.</p>
        : (
          <ol className="mt-1 max-h-48 space-y-1 overflow-y-auto text-xs" aria-label="Point by point log">
            {points.map(point => (
              <li key={point.sequence} className="flex flex-wrap gap-x-2 text-muted-foreground">
                <span className="font-mono tabular-nums">#{point.sequence}</span>
                <span className="font-medium text-foreground">{(point.scorer ?? []).join(' / ') || `Side ${point.side}`}</span>
                {point.score && <span className="font-mono tabular-nums">{point.score.a}–{point.score.b}</span>}
                {point.server && <span>serve {point.server}</span>}
                {point.game && <span>game {point.game}</span>}
              </li>
            ))}
          </ol>
        ))}
    </div>
  );
}
