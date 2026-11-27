import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '../../components/ui/Button';
import { Skeleton } from '../../components/ui/skeleton';
import {
  BracketSection, Placements, ResultsState, StandingsTables, useCategoryResults,
} from '../../components/tournament/CategoryResults';
import { resultsApi } from '../../lib/api';
import { useConfirm } from '../../hooks/use-confirm';

const listLines = items => items.map(item => `• ${item}`).join('\n');

function CategoryPanel({ tournamentId, categoryId }) {
  const { data, error, loading, reload } = useCategoryResults(tournamentId, categoryId);
  return (
    <ResultsState loading={loading && !data} error={!data ? error : ''} onRetry={reload}>
      {data && <div className="space-y-5">
        <section className="space-y-2">
          <h3 className="text-sm font-semibold text-foreground">Final placements</h3>
          <Placements placements={data.placements} format={data.category.format} />
        </section>
        {data.brackets.length > 0 && <section className="space-y-2">
          <h3 className="text-sm font-semibold text-foreground">Live standings</h3>
          <StandingsTables brackets={data.brackets} qualifyPerGroup={data.category.qualifyPerGroup} showQualify={data.category.format === 'group_then_knockout'} />
        </section>}
        {data.knockout.rounds.length > 0 && <section className="space-y-2">
          <h3 className="text-sm font-semibold text-foreground">Knockout bracket</h3>
          <BracketSection data={data} />
          <p className="text-sm text-muted-foreground">Only the assigned umpire records disqualifications at the court.</p>
        </section>}
      </div>}
    </ResultsState>
  );
}

export default function ResultsPanel({ tournament, onMutate }) {
  const [summary, setSummary] = useState(null);
  const [error, setError] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [busy, setBusy] = useState(false);
  const [requestConfirm, confirmDialog] = useConfirm();

  const load = useCallback(async () => {
    try {
      const result = await resultsApi.tournament(tournament._id);
      setSummary(result?.data ?? null);
      setCategoryId(current => current || result?.data?.categories.find(item => item.drawStatus === 'locked')?.id || result?.data?.categories[0]?.id || '');
      setError('');
    } catch (failure) {
      setError(failure.message);
    }
  }, [tournament._id]);

  useEffect(() => {
    const timer = window.setTimeout(load, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  async function complete() {
    if (summary.categories.every(category => category.completed) && !await requestConfirm({
      title: 'Complete the tournament?',
      message: 'Publish and lock the tournament’s final results.',
      confirmLabel: 'Complete tournament',
    })) return;
    setBusy(true);
    try {
      try {
        await resultsApi.complete(tournament._id, {});
      } catch (failure) {
        if (failure.code !== 'CONFIRMATION_REQUIRED') throw failure;
        const unfinished = failure.details?.unfinished ?? [];
        if (!await requestConfirm({ title: 'Complete the tournament?', message: `${failure.message}\n\n${listLines(unfinished.map(item => `${item.label}: ${item.reason}`))}\n\nLock all results?`, confirmLabel: 'Complete tournament', tone: 'danger' })) return;
        await resultsApi.complete(tournament._id, { confirm: true });
      }
      toast.success('Tournament completed. Final results are published and locked.');
      await load();
      onMutate?.();
    } catch (failure) {
      toast.error(failure.message);
    } finally {
      setBusy(false);
    }
  }

  if (error) return <p role="alert" className="flex flex-wrap items-center gap-2 text-sm text-destructive">{error}<Button size="sm" variant="outline" onClick={load}>Retry</Button></p>;
  if (!summary) return <Skeleton role="status" aria-label="Loading results" className="h-32 w-full" />;
  const finished = summary.categories.filter(item => item.completed).length;
  const completed = summary.tournament.status === 'completed';

  return (
    <div className="space-y-5">
      {confirmDialog}
      <div className="flex flex-col gap-3 rounded-xl border border-border p-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-muted-foreground">
          {finished} of {summary.categories.length} categor{summary.categories.length === 1 ? 'y' : 'ies'} completed.
          {completed && ' Results are locked.'}
        </p>
        {!completed && ['closed', 'ongoing'].includes(summary.tournament.status) && (
          <Button disabled={busy} onClick={complete}>
            {busy ? 'Completing…' : 'Complete tournament'}
          </Button>
        )}
      </div>
      {summary.categories.length === 0
        ? <p className="text-sm text-muted-foreground">No categories yet.</p>
        : <>
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {summary.categories.map(category => (
              <button key={category.id} type="button" onClick={() => setCategoryId(category.id)}
                className={`min-w-0 rounded-xl border p-3 text-left ${category.id === categoryId ? 'border-brand-accent bg-brand-accent/5' : 'border-border'}`}>
                <span className="block truncate text-sm font-medium text-foreground" title={category.label}>{category.label}</span>
                <span className="block truncate text-xs text-muted-foreground" title={category.champion?.name}>
                  {category.completed ? `Champion: ${category.champion?.name ?? '—'}` : category.drawStatus === 'locked' ? 'In progress' : 'Draw not locked'}
                </span>
              </button>
            ))}
          </div>
          {categoryId && <CategoryPanel key={categoryId} tournamentId={tournament._id} categoryId={categoryId} />}
        </>}
    </div>
  );
}
