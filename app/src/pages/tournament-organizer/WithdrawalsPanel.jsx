import { RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '../../components/ui/Button';
import Pager from '../../components/shared/Pager';
import StatusPill from '../../components/shared/StatusPill';
import { withdrawalApi } from '../../lib/api';
import { useCurrentTournament } from '../../app/current-tournament';

const PAGE_SIZE = 10;
const manila = value => value ? new Intl.DateTimeFormat('en-PH', { timeZone: 'Asia/Manila', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) : '—';
const REFUND_LABELS = { refund_pending: 'Refund pending', refunded: 'Refunded', refund_denied: 'Refund denied' };
const REFUND_TONES = { refund_pending: 'warning', refunded: 'success', refund_denied: 'danger' };
const matchLine = match => `• ${match.gameNumber ? `G${match.gameNumber} ` : ''}${match.round}: ${match.labelA} vs ${match.labelB}`;

/**
 * Registrations → Withdrawals: requests sent after the cutoff, and withdrawn entries
 * whose unplayed matches still need the manager's walkover confirmation.
 */
export default function WithdrawalsPanel() {
  const current = useCurrentTournament();
  const tournamentId = current?.tournament?.id ?? '';
  const [view, setView] = useState('requests');
  const [page, setPage] = useState(0);
  const [rows, setRows] = useState(null);
  const [meta, setMeta] = useState(null);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState('');

  const load = useCallback(async () => {
    if (!tournamentId) { setRows([]); setMeta(null); return; }
    try {
      const result = await withdrawalApi.list({ view, tournamentId, page: page + 1, limit: PAGE_SIZE });
      setRows(result?.data ?? []);
      setMeta(result?.meta ?? null);
      setError('');
    } catch (failure) {
      setRows([]);
      setError(failure.message);
    }
  }, [view, page, tournamentId]);

  useEffect(() => {
    const timer = setTimeout(load, 0);
    return () => clearTimeout(timer);
  }, [load]);

  async function run(id, action) {
    setBusyId(id);
    try {
      await action();
      await load();
    } catch (failure) {
      toast.error(failure.message);
    } finally {
      setBusyId('');
    }
  }

  const decide = row => async approve => run(row.id, async () => {
    const note = window.prompt(approve ? 'Optional note to the player' : 'Reason for denying (sent to the player)') ?? null;
    if (note === null) return;
    if (!approve && !note.trim()) { toast.error('Enter a reason to deny the request'); return; }
    const result = await withdrawalApi.decideRequest(row.id, { action: approve ? 'approve' : 'deny', ...(note.trim() ? { note: note.trim() } : {}) });
    toast.success(approve ? 'Withdrawal approved. Players and refund queue updated.' : 'Request denied. The entry stays active.');
    if (result?.data?.needsWalkoverConfirmation) toast.warning('The draw is locked: confirm the walkovers in the Withdrawn view.');
  });

  const confirmWalkovers = row => run(row.id, async () => {
    try {
      await withdrawalApi.confirmWalkovers(row.id, {});
    } catch (failure) {
      if (failure.code !== 'CONFIRMATION_REQUIRED') throw failure;
      const matches = failure.details?.matches ?? [];
      if (!window.confirm(`${failure.message}\n\n${matches.map(matchLine).join('\n') || '• no unplayed matches'}`)) return;
      const result = await withdrawalApi.confirmWalkovers(row.id, { confirm: true });
      toast.success(`${result?.data?.walkovers ?? 0} walkover${result?.data?.walkovers === 1 ? '' : 's'} recorded. Standings and bracket updated.`);
      if (result?.data?.conflicts?.length) toast.warning('New schedule conflicts after advancement. Review the schedule.');
    }
  });

  const pageCount = Math.max(1, Math.ceil((meta?.total ?? 0) / PAGE_SIZE));
  return (
    <div className="space-y-3">
      <div className="space-y-2">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm font-semibold text-foreground">{view === 'requests' ? 'Requests after the cutoff' : 'Withdrawn entries'}</p>
          <div className="inline-flex w-fit rounded-full border border-border p-1" role="group" aria-label="Withdrawal view">
            {[['requests', `Requests (${meta?.requestCount ?? 0})`], ['withdrawn', 'Withdrawn']].map(([value, label]) => (
              <button key={value} type="button" aria-pressed={view === value}
                className={`whitespace-nowrap rounded-full px-3 py-1 text-sm ${view === value ? 'bg-brand-accent text-white' : 'text-muted-foreground'}`}
                onClick={() => { setView(value); setPage(0); setRows(null); }}>{label}</button>
            ))}
          </div>
        </div>
        <p className="text-sm text-muted-foreground">
          {view === 'requests'
            ? 'Requests sent after the withdrawal cutoff. You decide; approving withdraws the whole entry and queues a refund for paid entries.'
            : 'Withdrawn entries. In a locked draw, confirm the walkover list before unplayed matches change. Played results stay.'}
        </p>
      </div>
      <div className="space-y-3">
        {error ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-6 text-sm">
            <p className="text-destructive">{error}</p>
            <Button size="sm" variant="outline" onClick={() => { setRows(null); load(); }}><RefreshCw size={14} /> Retry</Button>
          </div>
        ) : rows === null ? <p className="py-6 text-sm text-muted-foreground">Loading withdrawals…</p>
          : rows.length === 0 ? <p className="py-6 text-sm text-muted-foreground">{view === 'requests' ? 'No pending withdrawal requests.' : 'No withdrawn entries.'}</p>
            : rows.map(row => (
              <div key={row.id} className="min-w-0 space-y-2 rounded-xl border border-border p-3">
                <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <p className="font-mono text-xs text-muted-foreground">{row.entryCode || '—'}</p>
                    <p className="truncate font-semibold text-foreground" title={row.names}>{row.names}</p>
                    <p className="truncate text-xs text-muted-foreground" title={`${row.category} · ${row.tournament}`}>{row.category} · {row.tournament} · {row.team}</p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {row.refundStatus && <StatusPill tone={REFUND_TONES[row.refundStatus]}>{REFUND_LABELS[row.refundStatus]}</StatusPill>}
                    {row.needsWalkovers && <StatusPill tone="warning">Bracket fix needed</StatusPill>}
                    {row.withdrawal?.walkoversConfirmedAt && <StatusPill tone="success">Walkovers recorded</StatusPill>}
                  </div>
                </div>
                {view === 'requests' && row.request ? (
                  <p className="break-words text-sm text-muted-foreground">
                    Requested {manila(row.request.requestedAt)} (Manila): {row.request.reasonLabel}{row.request.note ? ` — ${row.request.note}` : ''}
                  </p>
                ) : row.withdrawal && (
                  <p className="break-words text-sm text-muted-foreground">
                    Withdrawn {manila(row.withdrawal.at)} (Manila) {row.withdrawal.beforeCutoff ? 'before' : 'after'} the cutoff: {row.withdrawal.reasonLabel}{row.withdrawal.note ? ` — ${row.withdrawal.note}` : ''}
                  </p>
                )}
                {row.needsWalkovers && (
                  <ul className="space-y-0.5 text-xs text-muted-foreground">
                    {row.unplayedMatches.slice(0, 6).map(match => <li key={match.matchId} className="truncate" title={matchLine(match)}>{matchLine(match)}</li>)}
                    {row.unplayedMatches.length > 6 && <li>…and {row.unplayedMatches.length - 6} more</li>}
                  </ul>
                )}
                <div className="flex flex-wrap gap-2">
                  {view === 'requests' && <>
                    <Button size="sm" disabled={busyId === row.id} className="bg-brand-accent text-white hover:bg-[#094d12]" onClick={() => decide(row)(true)}>Approve withdrawal</Button>
                    <Button size="sm" variant="outline" disabled={busyId === row.id} onClick={() => decide(row)(false)}>Deny</Button>
                  </>}
                  {row.needsWalkovers && <Button size="sm" disabled={busyId === row.id} onClick={() => confirmWalkovers(row)}>Review and confirm walkovers</Button>}
                </div>
              </div>
            ))}
        {meta && meta.total > PAGE_SIZE && (
          <div className="flex justify-end">
            <Pager page={page} pageCount={pageCount} label={`Page ${page + 1} of ${pageCount} · ${meta.total} entries`}
              onPrev={() => setPage(current => Math.max(0, current - 1))}
              onNext={() => setPage(current => Math.min(pageCount - 1, current + 1))} />
          </div>
        )}
      </div>
    </div>
  );
}
