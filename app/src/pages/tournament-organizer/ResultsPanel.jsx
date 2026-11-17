import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import {
  BracketSection, Placements, ResultsState, StandingsTables, useCategoryResults,
} from '../../components/tournament/CategoryResults';
import { resultsApi } from '../../lib/api';

const listLines = items => items.map(item => `• ${item}`).join('\n');

function DisqualifyEntry({ tournamentId, data, onDone }) {
  const [entryId, setEntryId] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const entries = (data?.brackets ?? []).flatMap(bracket => bracket.standings)
    .concat((data?.knockout.rounds ?? []).flatMap(round => round.matches.flatMap(match => match.sides)))
    .filter(item => item.entryId)
    .filter((item, index, all) => all.findIndex(other => other.entryId === item.entryId) === index);
  if (!entries.length || data?.tournament.resultsLockedAt) return null;

  async function submit() {
    if (!entryId) return;
    setBusy(true);
    try {
      try {
        await resultsApi.disqualify(tournamentId, data.category.id, entryId, { reason: reason || undefined });
      } catch (error) {
        if (error.code !== 'CONFIRMATION_REQUIRED') throw error;
        const matches = error.details?.matches ?? [];
        const message = `${error.message}\n\nMatches that become walkovers now:\n${matches.length ? listLines(matches.map(match => `${match.round}: ${match.labelA} vs ${match.labelB}`)) : '• none yet'}`;
        if (!window.confirm(message)) return;
        await resultsApi.disqualify(tournamentId, data.category.id, entryId, { reason: reason || undefined, confirm: true });
      }
      toast.success('Entry disqualified. Standings and bracket recalculated.');
      setEntryId('');
      setReason('');
      onDone();
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="border-0 bg-card shadow-sm">
      <CardHeader className="pb-2">
        <CardTitle className="font-display text-base">Disqualify an entry</CardTitle>
        <CardDescription>Played results stand. Unplayed matches become walkovers for the opponents after you confirm.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
        <select aria-label="Entry to disqualify" className="h-10 min-w-0 rounded-lg border border-border bg-background px-3 text-sm" value={entryId} onChange={event => setEntryId(event.target.value)}>
          <option value="">Choose entry…</option>
          {entries.map(item => <option key={item.entryId} value={item.entryId}>{item.name}</option>)}
        </select>
        <input aria-label="Reason" placeholder="Reason (optional)" maxLength={500} className="h-10 min-w-0 rounded-lg border border-border bg-background px-3 text-sm"
          value={reason} onChange={event => setReason(event.target.value)} />
        <Button variant="outline" disabled={!entryId || busy} onClick={submit}>Disqualify</Button>
      </CardContent>
    </Card>
  );
}

function CategoryPanel({ tournamentId, categoryId, onChanged }) {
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
        </section>}
        <DisqualifyEntry tournamentId={tournamentId} data={data} onDone={() => { reload(); onChanged(); }} />
      </div>}
    </ResultsState>
  );
}

export default function ResultsPanel({ tournament, onMutate }) {
  const [summary, setSummary] = useState(null);
  const [error, setError] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [busy, setBusy] = useState(false);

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
    setBusy(true);
    try {
      try {
        await resultsApi.complete(tournament._id, {});
      } catch (failure) {
        if (failure.code !== 'CONFIRMATION_REQUIRED') throw failure;
        const unfinished = failure.details?.unfinished ?? [];
        if (!window.confirm(`${failure.message}\n\n${listLines(unfinished.map(item => `${item.label}: ${item.reason}`))}\n\nComplete the tournament and lock all results?`)) return;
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
  if (!summary) return <p role="status" className="text-sm text-muted-foreground">Loading results…</p>;
  const finished = summary.categories.filter(item => item.completed).length;
  const completed = summary.tournament.status === 'completed';

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 rounded-xl border border-border p-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-muted-foreground">
          {finished} of {summary.categories.length} categor{summary.categories.length === 1 ? 'y' : 'ies'} completed.
          {completed && ' Results are locked.'}
        </p>
        {!completed && ['closed', 'ongoing'].includes(summary.tournament.status) && (
          <Button className="bg-brand-accent text-white hover:bg-[#094d12]" disabled={busy} onClick={complete}>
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
          {categoryId && <CategoryPanel key={categoryId} tournamentId={tournament._id} categoryId={categoryId} onChanged={load} />}
        </>}
    </div>
  );
}
