import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Shuffle } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import SubTabs, { useTabParam } from '../../components/shared/SubTabs';
import { drawApi, resultsApi, tournamentApi, withdrawalApi } from '../../lib/api';
import { BracketSection, ResultsState, StandingsTables, useCategoryResults } from '../../components/tournament/CategoryResults';

const activeStatuses = new Set(['open', 'closed', 'ongoing']);
const TIE_BREAK_STEPS = [
  { value: 'game_difference', label: 'Game difference' },
  { value: 'point_difference', label: 'Point difference' },
  { value: 'points_scored', label: 'Total points scored' },
];
const emptySelect = <option value="">Choose…</option>;

function SelectField({ label, value, onChange, children, disabled = false }) {
  return (
    <label className="grid min-w-0 gap-1.5 text-sm font-medium text-foreground">
      {label}
      <select className="h-10 min-w-0 rounded-lg border border-border bg-background px-3 text-sm" value={value} onChange={onChange} disabled={disabled}>
        {children}
      </select>
    </label>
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
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedTournament = searchParams.get('tournament');
  const requestedCategory = searchParams.get('category');
  const [tournaments, setTournaments] = useState([]);
  const [categories, setCategories] = useState([]);
  const [tournamentId, setTournamentId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [draw, setDraw] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [entryA, setEntryA] = useState('');
  const [entryB, setEntryB] = useState('');
  const [seedValues, setSeedValues] = useState({});
  const [showTournamentPicker, setShowTournamentPicker] = useState(false);
  const [pendingTournamentId, setPendingTournamentId] = useState('');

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
    let active = true;
    tournamentApi.mine()
      .then(result => {
        if (!active) return;
        const available = (result?.data ?? []).filter(item => activeStatuses.has(item.status));
        setTournaments(available);
        setTournamentId(current => available.some(item => String(item._id) === current)
          ? current
          : available.find(item => String(item._id) === requestedTournament)?._id ?? available[0]?._id ?? '');
      })
      .catch(error => toast.error(error.message))
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [requestedTournament]);

  useEffect(() => {
    if (!tournamentId) return undefined;
    let active = true;
    tournamentApi.categories(tournamentId)
      .then(result => {
        if (!active) return;
        const next = result?.data ?? [];
        setCategories(next);
        setCategoryId(current => next.some(item => String(item._id) === current)
          ? current
          : next.find(item => String(item._id) === requestedCategory)?._id ?? next[0]?._id ?? '');
        if (next.length === 0) setLoading(false);
      })
      .catch(error => {
        toast.error(error.message);
        setLoading(false);
      });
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

  const selectedTournament = tournaments.find(item => String(item._id) === tournamentId);
  const selectedCategory = categories.find(item => String(item._id) === categoryId);
  const pendingTournament = tournaments.find(item => String(item._id) === pendingTournamentId);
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
  const results = useCategoryResults(tournamentId, categoryId, { poll: tab === 'knockout' || tab === 'standings' });

  async function act(action, confirm = false) {
    if (!draw || !selectedCategory) return;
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
    if (!window.confirm(message)) return;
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

  async function saveTieBreak(change) {
    const current = results.data?.tieBreak ?? { gameDifference: true, order: TIE_BREAK_STEPS.map(step => step.value) };
    setBusy(true);
    try {
      await resultsApi.tieBreak(tournamentId, { ...current, ...change });
      toast.success('Tie-break settings saved');
      await results.reload();
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusy(false);
    }
  }

  function changeTournament() {
    if (!pendingTournament || String(pendingTournament._id) === tournamentId) {
      setShowTournamentPicker(false);
      return;
    }
    const nextId = String(pendingTournament._id);
    setDraw(null);
    setLoading(true);
    setTournamentId(nextId);
    setCategoryId('');
    setCategories([]);
    setShowTournamentPicker(false);
    setSearchParams(previous => {
      const next = new URLSearchParams(previous);
      next.set('tournament', nextId);
      next.delete('category');
      return next;
    }, { replace: true });
  }

  const tabs = [
    { value: 'groups', label: 'Brackets' },
    { value: 'standings', label: 'Standings' },
    { value: 'knockout', label: 'Knockout' },
    { value: 'settings', label: 'Settings' },
  ];

  return (
    <Page>
      <PageHeader eyebrow="Competition" title="Tournament draws" description="Generate, review, and lock badminton draws." />
      <Card className="border-0 bg-card shadow-sm">
        <CardContent className="grid gap-3 pt-5 sm:grid-cols-2">
          <div className="flex min-w-0 items-end gap-3">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-foreground">Tournament</p>
              <p className="mt-2 break-words text-sm text-muted-foreground">
                {selectedTournament ? `${selectedTournament.name} · ${selectedTournament.status}` : 'No eligible tournament'}
              </p>
            </div>
            <Button type="button" variant="outline" disabled={loading || busy || tournaments.length < 2} onClick={() => {
              setPendingTournamentId(tournamentId);
              setShowTournamentPicker(value => !value);
            }}>Change tournament</Button>
          </div>
          <SelectField label={`Category (${categories.length} available)`} value={categoryId} disabled={loading || busy || categories.length === 0}
            onChange={event => { setDraw(null); setLoading(true); setCategoryId(event.target.value); }}>
            {emptySelect}
            {categories.map((item, index) => <option key={item._id} value={item._id}>{categoryLabel(item, index)}</option>)}
          </SelectField>
        </CardContent>
      </Card>
      {showTournamentPicker && (
        <Card className="border-brand-accent/30 bg-card shadow-sm">
          <CardHeader>
            <CardTitle className="font-display text-lg">Choose tournament</CardTitle>
            <CardDescription>Select target first, then confirm switch.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid gap-2 sm:grid-cols-2">
              {tournaments.map(item => (
                <label key={item._id} className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 ${
                  String(item._id) === pendingTournamentId ? 'border-brand-accent bg-brand-accent/5' : 'border-border'
                }`}>
                  <input type="radio" name="draw-tournament" value={item._id} checked={String(item._id) === pendingTournamentId}
                    onChange={() => setPendingTournamentId(String(item._id))} />
                  <span className="min-w-0">
                    <span className="block break-words text-sm font-medium text-foreground">{item.name}</span>
                    <span className="text-xs capitalize text-muted-foreground">{item.status}</span>
                  </span>
                </label>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="button" disabled={!pendingTournament || pendingTournamentId === tournamentId || loading || busy} onClick={changeTournament}>
                Switch to {pendingTournament?.name ?? 'selected tournament'}
              </Button>
              <Button type="button" variant="outline" onClick={() => setShowTournamentPicker(false)}>Cancel</Button>
            </div>
          </CardContent>
        </Card>
      )}

      {!selectedTournament || !selectedCategory
        ? <p className="text-sm text-muted-foreground">Choose an open tournament and category to manage its draw.</p>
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
              ? <Button disabled={busy || loading} onClick={() => act('generate')} className="bg-brand-accent text-white hover:bg-[#094d12]"><Shuffle size={16} /> Generate draw</Button>
              : <>
                {draft && <Button disabled={busy || loading} onClick={() => {
                  if (window.confirm('Replace current draft draw?')) act('regenerate', true);
                }} className="bg-brand-accent text-white hover:bg-[#094d12]"><Shuffle size={16} /> Regenerate</Button>}
                {draft && <Button disabled={busy || loading} variant="outline" onClick={() => {
                  const needsConfirm = draw.registrationOpen || draw.paymentWarnings > 0;
                  const message = needsConfirm
                    ? `Lock draw? Registration open: ${draw.registrationOpen ? 'yes' : 'no'}. Approved/payment-submitted entries: ${draw.paymentWarnings}.`
                    : 'Lock draw? Managers can no longer move entries or change seeds.';
                  if (window.confirm(message)) act('lock', needsConfirm);
                }}>Lock draw</Button>}
                <Button disabled={busy || loading} variant="outline" onClick={() => {
                  if (window.confirm('Reset draw and unlock it?')) act('reset', true);
                }}>Reset</Button>
              </>}
            <span className="text-sm text-muted-foreground">Status: {draw?.drawStatus ?? 'not generated'} · Revision {draw?.drawRevision ?? 0}</span>
          </div>

          <SubTabs tabs={tabs} value={tab} onChange={setTab} label="Draw sections" />
          {loading ? <p className="text-sm text-muted-foreground">Loading draw…</p> : tab === 'groups'
            ? groups.length
              ? <div className="grid gap-4 lg:grid-cols-2">{groups.map(([key, items]) => (
                <Card key={key} className="border-0 bg-card shadow-sm">
                  <CardHeader><CardTitle className="font-display text-lg">Bracket {key}</CardTitle><CardDescription>{items.length} round-robin matches</CardDescription></CardHeader>
                  <CardContent className="grid gap-3 sm:grid-cols-2">{items.map(match => <Match key={match._id} match={match} />)}</CardContent>
                </Card>
              ))}</div>
              : <p className="text-sm text-muted-foreground">This format has no round-robin brackets.</p>
            : tab === 'standings'
              ? <ResultsState loading={results.loading && !results.data} error={!results.data ? results.error : ''} onRetry={results.reload}>
                <StandingsTables brackets={results.data?.brackets} qualifyPerGroup={results.data?.category.qualifyPerGroup} showQualify={selectedCategory.format === 'group_then_knockout'} />
              </ResultsState>
              : tab === 'knockout'
              ? knockoutRounds.length
                ? <ResultsState loading={results.loading && !results.data} error={!results.data ? results.error : ''} onRetry={results.reload}>
                  <BracketSection data={results.data} />
                </ResultsState>
                : <p className="text-sm text-muted-foreground">No knockout stage generated.</p>
              : <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
                <Card className="border-0 bg-card shadow-sm">
                  <CardHeader><CardTitle className="font-display text-lg">Move entries</CardTitle><CardDescription>Swap two entries across current draw matches.</CardDescription></CardHeader>
                  <CardContent className="space-y-3">
                    <SelectField label="First entry" value={entryA} onChange={event => setEntryA(event.target.value)}>
                      {emptySelect}{(draw?.entries ?? []).filter(entry => entry.inDraw).map(entry => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
                    </SelectField>
                    <SelectField label="Second entry" value={entryB} onChange={event => setEntryB(event.target.value)}>
                      {emptySelect}{(draw?.entries ?? []).filter(entry => entry.inDraw).map(entry => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
                    </SelectField>
                    <Button disabled={!draft || busy || !matches.length} onClick={moveEntries} variant="outline">Swap entries</Button>
                    {selectedCategory.citySeparation && <p className="text-xs text-muted-foreground">City separation was requested for bracket placement.</p>}
                  </CardContent>
                </Card>
                <Card className="border-0 bg-card shadow-sm">
                  <CardHeader><CardTitle className="font-display text-lg">Seeds</CardTitle><CardDescription>Unique positions from 1 to active entry count. Changes need draft regeneration.</CardDescription></CardHeader>
                  <CardContent className="space-y-2">
                    {(draw?.entries ?? []).map(entry => (
                      <div key={entry.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-border p-2">
                        <span className="min-w-0 flex-1 break-words text-sm">{entry.name}{!entry.inDraw && <span className="ml-2 text-xs text-amber-700">late entry</span>}</span>
                        <input aria-label={`Seed for ${entry.name}`} className="h-9 w-20 rounded-md border border-border bg-background px-2" type="number" min="1" max={draw.entries.length} value={seedValues[entry.id] ?? ''} disabled={!draft || busy}
                          onChange={event => setSeedValues(previous => ({ ...previous, [entry.id]: event.target.value }))} />
                        <Button size="sm" variant="outline" disabled={!draft || busy} onClick={() => saveSeed(entry)}>Save</Button>
                      </div>
                    ))}
                  </CardContent>
                </Card>
                <Card className="border-0 bg-card shadow-sm xl:col-span-2">
                  <CardHeader><CardTitle className="font-display text-lg">Draw checks</CardTitle></CardHeader>
                  <CardContent className="space-y-1 text-sm text-muted-foreground">
                    <p>Active entries: {draw?.entries.length ?? 0}</p>
                    <p>Approved or payment-submitted entries awaiting activation: {draw?.paymentWarnings ?? 0}</p>
                    <p>Registration window open: {draw?.registrationOpen ? 'Yes' : 'No'}</p>
                    <p>City separation: {selectedCategory.citySeparation ? 'On' : 'Off'}</p>
                    {selectedCategory.format === 'single_elimination' && <p>Team separation: best-effort seed placement.</p>}
                  </CardContent>
                </Card>
                <Card className="border-0 bg-card shadow-sm xl:col-span-2">
                  <CardHeader>
                    <CardTitle className="font-display text-lg">Tie-breaks</CardTitle>
                    <CardDescription>Automatic ranking from match results.</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-2 text-sm text-muted-foreground">
                    <p>Wins first. When exactly two entries are level, their head-to-head result decides. Three or more go to game difference, then point difference, then total points. The defending champion and earlier registration are the final fallbacks, shown as “ranked by registration order”.</p>
                    <label className="flex items-center gap-2 text-foreground">
                      <input
                        type="checkbox"
                        checked={results.data?.tieBreak?.gameDifference ?? true}
                        disabled={busy || !results.data || Boolean(results.data?.tournament?.resultsLockedAt)}
                        onChange={event => saveTieBreak({ gameDifference: event.target.checked })}
                      />
                      Use game difference (when three or more are tied)
                    </label>
                    <ol className="space-y-1" aria-label="Tie-break order after wins and head-to-head">
                      {(results.data?.tieBreak?.order ?? TIE_BREAK_STEPS.map(step => step.value)).map((step, index, order) => (
                        <li key={step} className="flex min-w-0 items-center gap-2 text-foreground">
                          <span className="w-5 tabular-nums text-muted-foreground">{index + 1}.</span>
                          <span className="min-w-0 flex-1 truncate">{TIE_BREAK_STEPS.find(item => item.value === step)?.label ?? step}</span>
                          {[-1, 1].map(direction => (
                            <Button key={direction} type="button" size="xs" variant="outline"
                              aria-label={`Move ${step.replace('_', ' ')} ${direction < 0 ? 'up' : 'down'}`}
                              disabled={busy || !results.data || Boolean(results.data?.tournament?.resultsLockedAt) || !order[index + direction]}
                              onClick={() => {
                                const next = [...order];
                                [next[index], next[index + direction]] = [next[index + direction], next[index]];
                                saveTieBreak({ order: next });
                              }}>{direction < 0 ? 'Up' : 'Down'}</Button>
                          ))}
                        </li>
                      ))}
                    </ol>
                    {results.data?.tournament?.resultsLockedAt && <p>Results are locked because the tournament is complete.</p>}
                    <p>Changing this is blocked once a bracket match has started.</p>
                  </CardContent>
                </Card>
              </div>}
        </>}
    </Page>
  );
}
