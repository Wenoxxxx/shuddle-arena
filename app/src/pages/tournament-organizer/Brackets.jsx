import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Shuffle } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import { FormSelect } from '../../components/ui/FormSelect';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Skeleton } from '../../components/ui/skeleton';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import SubTabs, { useTabParam } from '../../components/shared/SubTabs';
import { drawApi, tournamentApi, withdrawalApi } from '../../lib/api';
import { useCurrentTournament } from '../../app/current-tournament';
import { useConfirm } from '../../hooks/use-confirm';
import { BracketSection, ResultsState, StandingsTables, useCategoryResults } from '../../components/tournament/CategoryResults';

const activeStatuses = new Set(['open', 'closed', 'ongoing']);
const CHOOSE = { value: '', label: 'Choose…' };

function SelectField({ label, value, onValueChange, options, disabled = false }) {
  return (
    <div className="grid min-w-0 gap-2">
      <Label>{label}</Label>
      <FormSelect label={label} value={value} onValueChange={onValueChange} options={[CHOOSE, ...options]} disabled={disabled} />
    </div>
  );
}

const categoryLabel = (category, index) => [
  `Category ${index + 1}`,
  { mens: "Men's", womens: "Women's", mixed: 'Mixed' }[category.gender] ?? category.gender,
  category.type === 'doubles' ? 'Doubles' : 'Singles',
  category.ageGroup,
  category.levelLabel,
].filter(Boolean).join(' · ');

function Match({ match }) {
  return (
    <div className="rounded-xl border border-border bg-muted/20 p-3">
      <p className="text-xs font-semibold text-muted-foreground">{match.matchNumber} · {match.status}</p>
      <p className="mt-2 break-words rounded-lg bg-card px-3 py-2 text-sm text-foreground">{match.labelA || 'TBD'}</p>
      <p className="mt-1 break-words rounded-lg bg-card px-3 py-2 text-sm text-foreground">{match.labelB || 'TBD'}</p>
    </div>
  );
}

export default function BracketsPage() {
  const [tab, setTab] = useTabParam('drawTab', 'standings');
  const [searchParams] = useSearchParams();
  const current = useCurrentTournament();
  const requestedCategory = searchParams.get('category');
  const tournamentId = current?.tournament?.id ?? '';
  const [categories, setCategories] = useState([]);
  const [categoryId, setCategoryId] = useState('');
  const [draw, setDraw] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [requestConfirm, confirmDialog] = useConfirm();
  const [entryA, setEntryA] = useState('');
  const [entryB, setEntryB] = useState('');
  const [seedValues, setSeedValues] = useState({});

  const loadDraw = useCallback(async () => {
    if (!tournamentId || !categoryId) return;
    try {
      const [categoryResult, drawResult] = await Promise.all([
        tournamentApi.categories(tournamentId),
        drawApi.manager(tournamentId, categoryId),
      ]);
      setCategories(categoryResult?.data ?? []);
      setDraw(drawResult?.data ?? null);
      setSeedValues(Object.fromEntries((drawResult?.data?.entries ?? []).map(entry => [entry.id, entry.seed ?? ''])));
    } catch (error) {
      toast.error(error.message);
    } finally {
      setLoading(false);
    }
  }, [tournamentId, categoryId]);

  useEffect(() => {
    if (!tournamentId) return undefined;
    let active = true;
    async function load() {
      setLoading(true);
      try {
        const result = await tournamentApi.categories(tournamentId);
        if (!active) return;
        const next = result?.data ?? [];
        setCategories(next);
        setCategoryId(currentId => next.some(item => String(item._id) === currentId)
          ? currentId
          : next.find(item => String(item._id) === requestedCategory)?._id ?? next[0]?._id ?? '');
        if (next.length === 0) setLoading(false);
      } catch (error) {
        if (!active) return;
        toast.error(error.message);
        setLoading(false);
      }
    }
    void load();
    return () => { active = false; };
  }, [tournamentId, requestedCategory]);

  useEffect(() => {
    if (!tournamentId || !categoryId) return undefined;
    let active = true;
    drawApi.manager(tournamentId, categoryId)
      .then(result => {
        if (!active) return;
        setDraw(result?.data ?? null);
        setSeedValues(Object.fromEntries((result?.data?.entries ?? []).map(entry => [entry.id, entry.seed ?? ''])));
      })
      .catch(error => { if (active) toast.error(error.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [tournamentId, categoryId]);

  const selectedTournament = current?.tournament ?? null;
  const selectedCategory = categories.find(item => String(item._id) === categoryId);
  const matches = useMemo(() => draw?.matches ?? [], [draw]);
  const groups = useMemo(() => {
    const map = new Map();
    matches.filter(match => match.stage === 'group').forEach(match => {
      const key = match.groupKey ?? 'A';
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(match);
    });
    return [...map.entries()];
  }, [matches]);
  const knockoutRounds = useMemo(() => {
    const map = new Map();
    matches.filter(match => match.stage === 'knockout').forEach(match => {
      if (!map.has(match.round)) map.set(match.round, []);
      map.get(match.round).push(match);
    });
    return [...map.entries()];
  }, [matches]);
  const draft = draw?.drawStatus !== 'locked';
  const drawEntryOptions = (draw?.entries ?? []).filter(entry => entry.inDraw).map(entry => ({ value: String(entry.id), label: entry.name }));
  const results = useCategoryResults(tournamentId, categoryId, { poll: tab === 'knockout' || tab === 'standings' });

  async function act(action, confirm = false) {
    if (!draw || !selectedCategory) return;
    if (action === 'generate' && !await requestConfirm({ title: 'Generate the draw?', message: 'Create a draft using the active entries in this category.', confirmLabel: 'Generate draw' })) return;
    setBusy(true);
    try {
      const body = { drawRevision: draw.drawRevision, ...(confirm ? { confirm: true } : {}) };
      const result = action === 'generate'
        ? await drawApi.generate(tournamentId, categoryId, { drawRevision: draw.drawRevision })
        : action === 'regenerate'
          ? await drawApi.regenerate(tournamentId, categoryId, body)
          : action === 'lock'
            ? await drawApi.lock(tournamentId, categoryId, body)
            : await drawApi.reset(tournamentId, categoryId, body);
      const warnings = result?.data?.warnings ?? [];
      if (warnings.length) toast.warning(warnings.join(' · '));
      else toast.success(action === 'lock' ? 'Draw locked' : action === 'reset' ? 'Draw reset' : 'Draw updated');
      await loadDraw();
    } catch (error) {
      toast.error(error.message);
      if (error.status === 409) await loadDraw();
    } finally {
      setBusy(false);
    }
  }

  async function lateEntry(entry, action) {
    const message = action === 'refund'
      ? `Leave ${entry.entryCode} (${entry.name}) out of the draw? The entry is cancelled, a refund is queued and the players are notified.`
      : 'Reset this draw? This clears the bracket and its schedule (the published schedule is withdrawn and players are notified). Generate and lock the draw again to include the late entry.';
    if (!await requestConfirm({
      title: action === 'refund' ? `Leave ${entry.entryCode} out?` : 'Reset this draw?',
      message,
      confirmLabel: action === 'refund' ? 'Leave out' : 'Reset draw',
      tone: 'danger',
    })) return;
    setBusy(true);
    try {
      await withdrawalApi.lateEntry(entry.id, { action, confirm: true });
      toast.success(action === 'refund' ? 'Entry left out. Refund queued under Payments → Refunds.' : 'Draw reset. Generate it again to include the late entry.');
      await loadDraw();
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusy(false);
    }
  }

  async function moveEntries() {
    if (!entryA || !entryB || entryA === entryB) return toast.error('Choose two different entries');
    if (!await requestConfirm({ title: 'Swap these entries?', message: 'Exchange the selected entries’ positions in the draft draw.', confirmLabel: 'Swap entries' })) return;
    setBusy(true);
    try {
      await drawApi.move(tournamentId, categoryId, { drawRevision: draw.drawRevision, entryA, entryB });
      setEntryA('');
      setEntryB('');
      toast.success('Entries swapped');
      await loadDraw();
    } catch (error) {
      toast.error(error.message);
      if (error.status === 409) await loadDraw();
    } finally {
      setBusy(false);
    }
  }

  async function saveSeed(entry) {
    if (!await requestConfirm({ title: 'Save the seed?', message: `Save the selected seed for ${entry.name}.`, confirmLabel: 'Save seed' })) return;
    setBusy(true);
    try {
      const value = seedValues[entry.id] === '' ? null : Number(seedValues[entry.id]);
      const result = await drawApi.seed(tournamentId, categoryId, {
        drawRevision: draw.drawRevision, entryId: entry.id, seed: value,
      });
      toast.success(result?.data?.regenerateRequired ? 'Seed saved. Regenerate draft to apply it.' : 'Seed saved');
      await loadDraw();
    } catch (error) {
      toast.error(error.message);
      if (error.status === 409) await loadDraw();
    } finally {
      setBusy(false);
    }
  }

  const tabs = [
    { value: 'groups', label: 'Brackets' },
    { value: 'standings', label: 'Standings' },
    { value: 'knockout', label: 'Knockout' },
    { value: 'settings', label: 'Settings' },
  ];

  return (
    <Page>
      {confirmDialog}
      <PageHeader title="Tournament draws" description="Generate, review, and lock category draws." />
      <Card>
        <CardContent className="grid gap-3 pt-5 sm:grid-cols-2">
          <div className="min-w-0">
            <p className="text-sm font-medium text-foreground">Tournament</p>
            <p className="mt-2 break-words text-sm text-muted-foreground">
              {selectedTournament ? `${selectedTournament.name} · ${selectedTournament.status}` : 'No current tournament'}
            </p>
          </div>
          <SelectField label={`Category (${categories.length} available)`} value={categoryId} disabled={loading || busy || categories.length === 0}
            onValueChange={value => { setDraw(null); setLoading(true); setCategoryId(value); }}
            options={categories.map((item, index) => ({ value: String(item._id), label: categoryLabel(item, index) }))} />
        </CardContent>
      </Card>

      {!selectedTournament || !activeStatuses.has(selectedTournament.status)
        ? <p className="text-sm text-muted-foreground">{selectedTournament ? 'Draws are available while the current tournament is open, closed or ongoing.' : 'Choose a current tournament on the Dashboard to manage its draw.'}</p>
        : !selectedCategory
        ? <p className="text-sm text-muted-foreground">Choose a category to manage its draw.</p>
        : <>
          {draw?.lateEntries > 0 && (
            <div role="status" className="space-y-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-foreground">
              <p>
                {draw.lateEntries} active {draw.lateEntries === 1 ? 'entry is' : 'entries are'} not in this draw. They will not be added automatically.
                {draft && ' Regenerate draft to include them.'}
              </p>
              {!draft && (draw.lateEntryList ?? []).map(entry => (
                <div key={entry.id} className="flex min-w-0 flex-col gap-2 rounded-lg bg-card/70 p-2 sm:flex-row sm:items-center sm:justify-between">
                  <span className="min-w-0 truncate" title={`${entry.entryCode} · ${entry.name} · ${entry.team}`}>
                    <span className="font-mono text-xs text-muted-foreground">{entry.entryCode}</span> {entry.name}
                  </span>
                  <span className="flex flex-wrap gap-2">
                    <Button size="sm" variant="outline" disabled={busy} onClick={() => lateEntry(entry, 'refund')}>Leave out and refund</Button>
                    <Button size="sm" variant="outline" disabled={busy || draw.scoredMatches > 0}
                      title={draw.scoredMatches > 0 ? 'Not allowed: a match already has a score' : undefined}
                      onClick={() => lateEntry(entry, 'reset_draw')}>Reset draw</Button>
                  </span>
                </div>
              ))}
              {!draft && draw.scoredMatches > 0 && <p className="text-xs text-muted-foreground">Reset is not available because {draw.scoredMatches} match{draw.scoredMatches === 1 ? ' has' : 'es have'} a score.</p>}
            </div>
          )}
          {draw?.withdrawnInDraft > 0 && (
            <p role="status" className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-foreground">
              {draw.withdrawnInDraft} withdrawn {draw.withdrawnInDraft === 1 ? 'entry is' : 'entries are'} still in this draft. Regenerate the draft to release {draw.withdrawnInDraft === 1 ? 'its place' : 'their places'}.
            </p>
          )}
          <div className="flex flex-wrap items-center gap-2">
            {!matches.length
              ? <Button disabled={busy || loading} onClick={() => act('generate')}><Shuffle size={16} /> Generate draw</Button>
              : <>
                {draft && <Button disabled={busy || loading} onClick={async () => {
                  if (await requestConfirm({ title: 'Replace draft draw?', message: 'The current draft draw is replaced.', confirmLabel: 'Regenerate' })) act('regenerate', true);
                }}><Shuffle size={16} /> Regenerate</Button>}
                {draft && <Button disabled={busy || loading} variant="outline" onClick={async () => {
                  const needsConfirm = draw.registrationOpen || draw.paymentWarnings > 0;
                  const message = needsConfirm
                    ? `Registration open: ${draw.registrationOpen ? 'yes' : 'no'}. Approved/payment-submitted entries: ${draw.paymentWarnings}.`
                    : 'Managers can no longer move entries or change seeds.';
                  if (await requestConfirm({ title: 'Lock draw?', message, confirmLabel: 'Lock draw' })) act('lock', needsConfirm);
                }}>Lock draw</Button>}
                <Button disabled={busy || loading} variant="outline" onClick={async () => {
                  if (await requestConfirm({ title: 'Reset draw?', message: 'The draw is reset and unlocked.', confirmLabel: 'Reset', tone: 'danger' })) act('reset', true);
                }}>Reset</Button>
              </>}
            <span className="text-sm text-muted-foreground">Status: {draw?.drawStatus ?? 'not generated'} · Revision {draw?.drawRevision ?? 0}</span>
          </div>

          <SubTabs tabs={tabs} value={tab} onChange={setTab} label="Draw sections" />
          {loading ? <div role="status" aria-label="Loading draw" className="grid gap-4 lg:grid-cols-2"><Skeleton className="h-48 w-full" /><Skeleton className="h-48 w-full" /></div> : tab === 'groups'
            ? groups.length
              ? <div className="grid gap-4 lg:grid-cols-2">{groups.map(([key, items]) => (
                <Card key={key}>
                  <CardHeader><CardTitle>Bracket {key}</CardTitle><CardDescription>{items.length} round-robin matches</CardDescription></CardHeader>
                  <CardContent className="grid gap-3 sm:grid-cols-2">{items.map(match => <Match key={match._id} match={match} />)}</CardContent>
                </Card>
              ))}</div>
              : <p className="text-sm text-muted-foreground">This format has no round-robin brackets.</p>
            : tab === 'standings'
              ? <>
                <p className="rounded-lg border border-border bg-muted/20 px-3 py-2 text-sm text-muted-foreground">
                  How ranking works: most match wins first. Head-to-head decides when exactly two entries are tied. For three or more, game difference, then point difference, then total points. The defending champion, then earlier registration, are the final fallbacks, shown as “ranked by registration order”.
                </p>
                <ResultsState loading={results.loading && !results.data} error={!results.data ? results.error : ''} onRetry={results.reload}>
                  <StandingsTables brackets={results.data?.brackets} qualifyPerGroup={results.data?.category.qualifyPerGroup} showQualify={results.data?.category.format === 'group_then_knockout'} />
                </ResultsState>
              </>
              : tab === 'knockout'
              ? knockoutRounds.length
                ? <ResultsState loading={results.loading && !results.data} error={!results.data ? results.error : ''} onRetry={results.reload}>
                  <BracketSection data={results.data} />
                </ResultsState>
                : <p className="text-sm text-muted-foreground">No knockout stage generated.</p>
              : <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
                <Card>
                  <CardHeader><CardTitle>Move entries</CardTitle><CardDescription>Swap two entries across current draw matches.</CardDescription></CardHeader>
                  <CardContent className="space-y-3">
                    <SelectField label="First entry" value={entryA} onValueChange={setEntryA} options={drawEntryOptions} />
                    <SelectField label="Second entry" value={entryB} onValueChange={setEntryB} options={drawEntryOptions} />
                    <Button disabled={!draft || busy || !matches.length} onClick={moveEntries} variant="outline">Swap entries</Button>
                    {selectedCategory.citySeparation && <p className="text-xs text-muted-foreground">City separation was requested for bracket placement.</p>}
                  </CardContent>
                </Card>
                <Card>
                  <CardHeader><CardTitle>Seeds</CardTitle><CardDescription>Unique positions from 1 to active entry count. Changes need draft regeneration.</CardDescription></CardHeader>
                  <CardContent className="space-y-2">
                    {(draw?.entries ?? []).map(entry => (
                      <div key={entry.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-border p-2">
                        <span className="min-w-0 flex-1 break-words text-sm">{entry.name}{!entry.inDraw && <span className="ml-2 text-xs text-amber-700">late entry</span>}</span>
                        <Input aria-label={`Seed for ${entry.name}`} className="h-9 w-20" type="number" min="1" max={draw.entries.length} value={seedValues[entry.id] ?? ''} disabled={!draft || busy}
                          onChange={event => setSeedValues(previous => ({ ...previous, [entry.id]: event.target.value }))} />
                        <Button size="sm" variant="outline" disabled={!draft || busy} onClick={() => saveSeed(entry)}>Save</Button>
                      </div>
                    ))}
                  </CardContent>
                </Card>
                <Card className="xl:col-span-2">
                  <CardHeader><CardTitle>Draw checks</CardTitle></CardHeader>
                  <CardContent className="space-y-1 text-sm text-muted-foreground">
                    <p>Active entries: {draw?.entries.length ?? 0}</p>
                    <p>Approved or payment-submitted entries awaiting activation: {draw?.paymentWarnings ?? 0}</p>
                    <p>Registration window open: {draw?.registrationOpen ? 'Yes' : 'No'}</p>
                    <p>City separation: {selectedCategory.citySeparation ? 'On' : 'Off'}</p>
                    {selectedCategory.format === 'single_elimination' && <p>Team separation: best-effort seed placement.</p>}
                  </CardContent>
                </Card>
              </div>}
        </>}
    </Page>
  );
}
