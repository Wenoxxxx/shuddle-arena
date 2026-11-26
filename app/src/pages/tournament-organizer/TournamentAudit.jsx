import { useEffect, useState } from 'react';
import { Button } from '../../components/ui/Button';
import { Skeleton } from '../../components/ui/skeleton';
import Pager from '../../components/shared/Pager';
import { reportsApi } from '../../lib/api';

const PAGE_SIZE = 20;
const dateTime = value => value ? new Intl.DateTimeFormat('en-PH', {
  timeZone: 'Asia/Manila', dateStyle: 'medium', timeStyle: 'short',
}).format(new Date(value)) : '—';

export default function TournamentAudit({ tournamentId }) {
  const [page, setPage] = useState(1);
  const [loaded, setLoaded] = useState(null);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let active = true;
    reportsApi.audit(tournamentId, { page, limit: PAGE_SIZE })
      .then(result => { if (active) { setLoaded({ tournamentId, page, result }); setError(''); } })
      .catch(failure => { if (active) setError(failure.message); });
    return () => { active = false; };
  }, [tournamentId, page, reloadKey]);

  if (error) return <p role="alert" className="flex flex-wrap items-center gap-2 text-sm text-destructive">{error}<Button size="sm" variant="outline" onClick={() => setReloadKey(value => value + 1)}>Retry</Button></p>;
  if (loaded?.tournamentId !== tournamentId || loaded.page !== page) return <Skeleton role="status" aria-label="Loading audit history" className="h-32 w-full" />;
  const data = loaded.result;
  if (data.data.length === 0) return <p className="text-sm text-muted-foreground">No tournament activity recorded yet.</p>;

  const pageCount = Math.max(1, Math.ceil(data.meta.total / PAGE_SIZE));
  return (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground">Read-only · Times shown in Asia/Manila</p>
      <div className="space-y-2">
        {data.data.map(row => (
          <details key={row.id} className="min-w-0 rounded-xl border border-border p-3">
            <summary className="flex min-w-0 cursor-pointer flex-wrap items-start justify-between gap-2">
              <span className="min-w-0">
                <span className="block break-words font-medium text-foreground">{row.action.replaceAll('_', ' ')}</span>
                <span className="block break-words text-xs text-muted-foreground">{row.actor} · {row.reason}</span>
              </span>
              <time className="shrink-0 text-xs text-muted-foreground">{dateTime(row.at)}</time>
            </summary>
            {(row.before || row.after) && <div className="mt-3 grid min-w-0 gap-3 sm:grid-cols-2">
              {row.before && <div className="min-w-0"><p className="text-xs font-semibold text-muted-foreground">Before</p><pre className="mt-1 max-h-48 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-muted/30 p-2 text-xs">{row.before}</pre></div>}
              {row.after && <div className="min-w-0"><p className="text-xs font-semibold text-muted-foreground">After</p><pre className="mt-1 max-h-48 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-muted/30 p-2 text-xs">{row.after}</pre></div>}
            </div>}
          </details>
        ))}
      </div>
      {data.meta.total > PAGE_SIZE && <div className="flex justify-end">
        <Pager page={page - 1} pageCount={pageCount} label={`Page ${page} of ${pageCount} · ${data.meta.total} events`}
          onPrev={() => setPage(value => Math.max(1, value - 1))}
          onNext={() => setPage(value => Math.min(pageCount, value + 1))} />
      </div>}
    </div>
  );
}
