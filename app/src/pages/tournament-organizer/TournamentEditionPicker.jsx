import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '../../components/ui/Button';
import { tournamentApi, reportsApi } from '../../lib/api';

export default function TournamentEditionPicker({ tournament, onMutate }) {
  const [tournaments, setTournaments] = useState(null);
  const [previousEditionId, setPreviousEditionId] = useState(tournament.previousEditionId ?? '');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  const load = useCallback(async () => {
    try {
      const result = await tournamentApi.mine({ limit: 100 });
      setTournaments(result?.data ?? []);
      setError('');
    } catch (failure) { setError(failure.message); }
  }, []);
  useEffect(() => {
    const timer = setTimeout(load, 0);
    return () => clearTimeout(timer);
  }, [load, reloadKey]);

  async function save() {
    setSaving(true);
    try {
      await reportsApi.linkEdition(tournament._id, previousEditionId || null);
      toast.success('Previous edition saved');
      onMutate();
    } catch (failure) { toast.error(failure.message); }
    finally { setSaving(false); }
  }

  const candidates = (tournaments ?? []).filter(item => item.status === 'completed' && item._id !== tournament._id);
  return (
    <section className="space-y-2 border-t border-border pt-4">
      <h3 className="text-sm font-semibold text-foreground">Tournament series</h3>
      <p className="text-sm text-muted-foreground">Link the completed previous edition. Matching category champions receive seed 1 when available.</p>
      {error ? <p role="alert" className="flex flex-wrap items-center gap-2 text-sm text-destructive">{error}<Button size="sm" variant="outline" onClick={() => setReloadKey(value => value + 1)}>Retry</Button></p>
        : !tournaments ? <p role="status" className="text-sm text-muted-foreground">Loading completed editions…</p>
          : <>
            {candidates.length === 0 && !previousEditionId
              ? <p className="text-sm text-muted-foreground">No completed tournaments available to link.</p>
              : <div className="flex flex-col gap-2 sm:flex-row">
                <select aria-label="Previous edition" className="h-10 min-w-0 flex-1 rounded-lg border border-border bg-background px-3 text-sm"
                  value={previousEditionId} onChange={event => setPreviousEditionId(event.target.value)}>
                  <option value="">No previous edition</option>
                  {candidates.map(item => <option key={item._id} value={item._id}>{item.name} · Edition {item.editionNumber ?? 1}</option>)}
                </select>
                <Button size="sm" disabled={saving || previousEditionId === (tournament.previousEditionId ?? '')} onClick={save}>
                  {saving ? 'Saving…' : 'Save series'}
                </Button>
              </div>}
          </>}
    </section>
  );
}
