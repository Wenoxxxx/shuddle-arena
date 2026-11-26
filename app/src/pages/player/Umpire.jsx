import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/card';
import { Input } from '../../components/ui/input';
import MatchCard from '../../components/tournament/MatchCard';
import PickleballScoreboard from '../../components/tournament/PickleballScoreboard';
import { umpirePlayerApi } from '../../lib/api';
import { useConfirm } from '../../hooks/use-confirm';
import PromptDialog from '../../components/shared/PromptDialog';

function CoinToss({ match, assignmentId, onSave, busy }) {
  const [serverSide, setServerSide] = useState('A');
  const [serverPlayerId, setServerPlayerId] = useState('');
  const [receiverPlayerId, setReceiverPlayerId] = useState('');
  const [endA, setEndA] = useState('near');
  const serverPlayers = match.sides[serverSide === 'A' ? 0 : 1].players;
  const receiverPlayers = match.sides[serverSide === 'A' ? 1 : 0].players;
  return <form className="space-y-3 rounded-xl border border-border p-3" noValidate onSubmit={event => {
    event.preventDefault();
    onSave({ assignmentId, expectedSequence: match.scoreSequence, serverSide, serverPlayerId, receiverPlayerId, endA });
  }}>
    <p className="font-semibold">Coin toss</p>
    <div className="grid gap-2 sm:grid-cols-2">
      <label className="grid gap-1 text-sm">Serving side
        <select className="h-10 rounded-lg border border-border bg-background px-3" value={serverSide}
          onChange={event => { setServerSide(event.target.value); setServerPlayerId(''); setReceiverPlayerId(''); }}>
          <option value="A">Side A</option><option value="B">Side B</option>
        </select>
      </label>
      <label className="grid gap-1 text-sm">Side A end
        <select className="h-10 rounded-lg border border-border bg-background px-3" value={endA} onChange={event => setEndA(event.target.value)}>
          <option value="near">Near</option><option value="far">Far</option>
        </select>
      </label>
      <label className="grid gap-1 text-sm">First server
        <select required className="h-10 rounded-lg border border-border bg-background px-3" value={serverPlayerId}
          onChange={event => setServerPlayerId(event.target.value)}>
          <option value="">Choose player</option>
          {serverPlayers.map(player => <option key={player.id} value={player.id}>{player.name}</option>)}
        </select>
      </label>
      <label className="grid gap-1 text-sm">First receiver
        <select required className="h-10 rounded-lg border border-border bg-background px-3" value={receiverPlayerId}
          onChange={event => setReceiverPlayerId(event.target.value)}>
          <option value="">Choose player</option>
          {receiverPlayers.map(player => <option key={player.id} value={player.id}>{player.name}</option>)}
        </select>
      </label>
    </div>
    <Button disabled={busy || !serverPlayerId || !receiverPlayerId}>Save coin toss</Button>
  </form>;
}

const sideLabel = (match, index) => match.sides?.[index]?.names?.join(' / ') || `Side ${index ? 'B' : 'A'}`;

/** Start the default timer, optionally naming which doubles partner is missing. */
function AbsentControls({ match, busy, onStart }) {
  const [side, setSide] = useState('A');
  const [playerId, setPlayerId] = useState('');
  const players = match.sides?.[side === 'A' ? 0 : 1]?.players ?? [];
  const start = () => {
    onStart({ absentSide: side, ...(playerId ? { absentPlayerId: playerId } : {}) });
    setPlayerId('');
  };
  return <div className="space-y-2">
    <div className="flex flex-wrap gap-2" role="group" aria-label="Absent side">
      {['A', 'B', 'both'].map(value => <Button key={value} size="sm" variant={side === value ? 'default' : 'outline'} disabled={busy}
        onClick={() => { setSide(value); setPlayerId(''); }}>
        {value === 'both' ? 'Both absent' : `Side ${value} absent`}
      </Button>)}
    </div>
    {players.length > 1 && side !== 'both' && (
      <label className="grid max-w-xs gap-1 text-xs text-muted-foreground">Missing player (optional)
        <select className="h-10 rounded-lg border border-border bg-background px-3 text-sm text-foreground" value={playerId}
          onChange={event => setPlayerId(event.target.value)}>
          <option value="">Whole side missing</option>
          {players.map(player => <option key={String(player.id)} value={String(player.id)}>{player.name}</option>)}
        </select>
      </label>
    )}
    <div><Button size="sm" variant="outline" disabled={busy} onClick={start}>Start default timer</Button></div>
  </div>;
}

/** Final-score entry for a paper-scored match, or a correction of a completed one. */
function ResultEditor({ match, correction, busy, onSave, onCancel }) {
  const [outcomeType, setOutcomeType] = useState(correction ? match.outcomeType ?? 'NORMAL' : 'NORMAL');
  const [winnerSide, setWinnerSide] = useState(match.winnerSide === 1 ? 'B' : 'A');
  const [reason, setReason] = useState('');
  const [games, setGames] = useState(match.scores?.length ? match.scores.map(({ a, b }) => ({ a, b })) : [{ a: 21, b: 0 }, { a: 21, b: 0 }]);
  const setGame = (index, side, value) => setGames(current => current.map((game, i) => i === index ? { ...game, [side]: Number(value) } : game));
  const selectClass = 'h-10 rounded-lg border border-border bg-background px-3';
  return <form className="grid gap-3 rounded-xl border border-border p-3" noValidate onSubmit={event => {
    event.preventDefault();
    onSave({
      outcomeType, reason,
      winnerSide: outcomeType === 'DOUBLE_DEFAULT' ? undefined : winnerSide,
      games: outcomeType === 'NORMAL' ? games : undefined,
    });
  }}>
    <p className="font-semibold">{correction ? 'Correct result' : 'Enter final score'}</p>
    <div className="grid gap-2 sm:grid-cols-2">
      <label className="grid gap-1 text-sm">Outcome
        <select className={selectClass} value={outcomeType} onChange={event => setOutcomeType(event.target.value)}>
          {[['NORMAL', 'Played to completion'], ['WALKOVER', 'Walkover'], ['RETIRED', 'Retired'], ['DISQUALIFIED', 'Disqualified'], ['DOUBLE_DEFAULT', 'Double default']]
            .map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      {outcomeType !== 'DOUBLE_DEFAULT' && <label className="grid gap-1 text-sm">Winner
        <select className={selectClass} value={winnerSide} onChange={event => setWinnerSide(event.target.value)}>
          <option value="A">{sideLabel(match, 0)}</option>
          <option value="B">{sideLabel(match, 1)}</option>
        </select>
      </label>}
    </div>
    {outcomeType === 'NORMAL' && <div className="space-y-2">
      <p className="text-xs font-medium text-muted-foreground">Per-game scores (side A – side B)</p>
      {games.map((game, index) => <div key={index} className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
        <Input type="number" min="0" max="200" aria-label={`Game ${index + 1} side A`} value={game.a}
          onChange={event => setGame(index, 'a', event.target.value)} />
        <span className="text-muted-foreground">–</span>
        <Input type="number" min="0" max="200" aria-label={`Game ${index + 1} side B`} value={game.b}
          onChange={event => setGame(index, 'b', event.target.value)} />
      </div>)}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" type="button" variant="outline" disabled={games.length >= 3}
          onClick={() => setGames(current => [...current, { a: 0, b: 0 }])}>Add game</Button>
        <Button size="sm" type="button" variant="ghost" disabled={games.length <= 1}
          onClick={() => setGames(current => current.slice(0, -1))}>Remove last game</Button>
      </div>
    </div>}
    <Input aria-label="Result note" placeholder={['RETIRED', 'DISQUALIFIED'].includes(outcomeType) ? 'Reason (required)' : 'Optional note'} maxLength={500}
      required={['RETIRED', 'DISQUALIFIED'].includes(outcomeType)} value={reason} onChange={event => setReason(event.target.value)} />
    {correction && <p className="text-sm text-amber-700">Corrections are allowed within 10 minutes and before the next match on the court or the fed match starts.</p>}
    <div className="flex flex-wrap gap-2">
      <Button size="sm" disabled={busy}>{busy ? 'Saving…' : correction ? 'Save correction' : 'Record result'}</Button>
      <Button size="sm" type="button" variant="outline" onClick={onCancel}>Cancel</Button>
    </div>
  </form>;
}

export default function UmpirePage() {
  const [assignments, setAssignments] = useState([]);
  const [assignmentId, setAssignmentId] = useState('');
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [dashboard, setDashboard] = useState(null);
  const [matchId, setMatchId] = useState('');
  const [error, setError] = useState('');
  const [assignmentError, setAssignmentError] = useState('');
  const [loadingAssignments, setLoadingAssignments] = useState(true);
  const [saved, setSaved] = useState('');
  const [retryAction, setRetryAction] = useState(null);
  const [busy, setBusy] = useState(false);
  const [requestConfirm, confirmDialog] = useConfirm();
  const [retireSide, setRetireSide] = useState(null);
  const [absentPicker, setAbsentPicker] = useState(false);
  const [warning, setWarning] = useState('');
  const [tick, setTick] = useState(0);
  const [editing, setEditing] = useState(false);
  const busyRef = useRef(false);

  const selectedMatch = useMemo(
    () => dashboard?.matches?.find(match => String(match.id) === String(matchId)) ?? null,
    [dashboard, matchId],
  );
  const selectedAssignment = assignments.find(item => String(item.id) === assignmentId);

  const loadAssignments = useCallback(async () => {
    setLoadingAssignments(true);
    try {
      const result = await umpirePlayerApi.mine();
      const items = result?.data ?? [];
      setAssignments(items);
      if (!assignmentId && items.length) setAssignmentId(String(items[0].id));
      setAssignmentError('');
    } catch (failure) { setAssignmentError(failure.message); }
    finally { setLoadingAssignments(false); }
  }, [assignmentId]);

  const reloadDashboard = useCallback(async () => {
    if (!assignmentId || !dashboard) return;
    try {
      const result = await umpirePlayerApi.dashboard(assignmentId);
      setDashboard(result?.data ?? null);
      setError('');
    } catch (failure) { setError(failure.message); }
  }, [assignmentId, dashboard]);

  useEffect(() => {
    const timer = window.setTimeout(loadAssignments, 0);
    return () => window.clearTimeout(timer);
  }, [loadAssignments]);
  useEffect(() => {
    if (!selectedMatch?.defaultDueAt) return undefined;
    const timer = window.setInterval(() => setTick(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [selectedMatch?.defaultDueAt]);

  async function unlock(event) {
    event.preventDefault();
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError('');
    try {
      const result = await umpirePlayerApi.unlock({ assignmentId, name, code });
      setDashboard(result?.data ?? null);
      const next = result?.data?.matches?.find(match => ['scheduled', 'live'].includes(match.status));
      setMatchId(next ? String(next.id) : '');
      setCode('');
      setSaved('');
    } catch (failure) { setError(failure.message); }
    finally { busyRef.current = false; setBusy(false); }
  }

  async function accept(action, id) {
    try {
      await umpirePlayerApi[action](id);
      toast.success(action === 'accept' ? 'Umpire invitation accepted' : 'Invitation declined');
      await loadAssignments();
    } catch (failure) { toast.error(failure.message); }
  }

  async function request(action, body, sequence = selectedMatch?.scoreSequence ?? 0) {
    if (!selectedMatch || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError('');
    setSaved('');
    try {
      const response = await umpirePlayerApi[action](selectedMatch.id, {
        assignmentId, expectedSequence: sequence, ...body,
      });
      if (action === 'start') setWarning(response?.data?.warning ?? '');
      setSaved(action === 'point' ? 'Last point saved.' : 'Action saved.');
      setRetryAction(null);
      await reloadDashboard();
    } catch (failure) {
      if (failure.status === 409 || failure.code === 'OUT_OF_ORDER') {
        setRetryAction(null);
        setError('Score changed on the server. Reloaded current score; retry your action.');
        await reloadDashboard();
      } else {
        setRetryAction({ action, body, sequence });
        setError(`${failure.message} Retry if the last action was not saved.`);
      }
    } finally { busyRef.current = false; setBusy(false); }
  }

  async function saveResult(body) {
    if (!selectedMatch || busyRef.current) return;
    const correction = selectedMatch.status === 'completed';
    const send = correction ? umpirePlayerApi.correct : umpirePlayerApi.result;
    busyRef.current = true;
    setBusy(true);
    setError('');
    setSaved('');
    try {
      let payload = { ...body, assignmentId, expectedSequence: selectedMatch.scoreSequence };
      let response;
      for (;;) {
        try {
          response = await send(selectedMatch.id, payload);
          break;
        } catch (failure) {
          const lines = (failure.details?.matches ?? []).map(item => `• ${item.round}: ${item.labelA} vs ${item.labelB}${item.score ? ` (${item.score})` : ''} · ${item.status}`).join('\n');
          if (failure.code === 'DOWNSTREAM_STARTED' && !payload.resetDownstream
            && await requestConfirm({ title: 'Reset later matches?', message: `${failure.message}\n\n${lines}`, confirmLabel: 'Reset and save', tone: 'danger' })) {
            payload = { ...payload, resetDownstream: true };
          } else if (failure.code === 'CONFIRMATION_REQUIRED' && !payload.confirm
            && await requestConfirm({ title: 'Save anyway?', message: `${failure.message}\n\n${lines || '• no other unplayed matches'}`, confirmLabel: 'Save anyway' })) {
            payload = { ...payload, confirm: true };
          } else throw failure;
        }
      }
      const resetCount = response?.data?.resetMatches?.length ?? 0;
      toast.success(correction ? 'Correction saved. Standings and bracket recalculated.' : 'Result recorded');
      if (resetCount) toast.warning(`${resetCount} later match${resetCount === 1 ? ' was' : 'es were'} reset.`);
      setEditing(false);
      await reloadDashboard();
    } catch (failure) {
      setError(failure.message);
      if (failure.code === 'OUT_OF_ORDER') await reloadDashboard();
    } finally { busyRef.current = false; setBusy(false); }
  }

  const sideNames = selectedMatch?.sides ?? [];
  const scoreState = selectedMatch?.scoreState;
  const serverSideIndex = scoreState?.serverSide === 'B' ? 1 : 0;
  const server = scoreState?.serverPlayerId
    ? sideNames[serverSideIndex]?.players?.find(player => String(player.id) === String(scoreState.serverPlayerId))?.name
    : null;
  const receiver = scoreState?.receiverPlayerId
    ? sideNames[1 - serverSideIndex]?.players?.find(player => String(player.id) === String(scoreState.receiverPlayerId))?.name
    : null;
  const score = scoreState?.games?.at(-1) ?? { a: 0, b: 0 };
  const court = scoreState?.serverSide
    ? ((scoreState.games.at(-1)?.[scoreState.serverSide === 'A' ? 'a' : 'b'] ?? 0) % 2 === 0 ? 'Right' : 'Left')
    : '—';

  return <Page>
    {confirmDialog}
    {retireSide && (
      <PromptDialog
        key={retireSide}
        title={`Retire side ${retireSide}?`}
        message="The opponent is awarded the win."
        fieldLabel="Reason for retiring"
        placeholder="Required"
        required
        confirmLabel="Retire side"
        tone="danger"
        busy={busy}
        onClose={() => { if (!busy) setRetireSide(null); }}
        onConfirm={reason => { setRetireSide(null); request('retire', { losingSide: retireSide, reason }); }}
      />
    )}
    <PageHeader eyebrow="Community" title="Umpire area" description="Your assigned court and its matches only. All times use Asia/Manila." />
    {!dashboard ? <>
      {assignmentError && <p role="alert" className="flex flex-wrap items-center gap-2 text-sm text-destructive">
        {assignmentError}<Button size="sm" variant="outline" onClick={loadAssignments}>Retry</Button>
      </p>}
      {error && <p role="alert" className="flex flex-wrap items-center gap-2 text-sm text-destructive">
        {error}<Button size="sm" variant="outline" onClick={() => setError('')}>Try again</Button>
      </p>}
      {loadingAssignments && assignments.length === 0 ? <p role="status" className="text-sm text-muted-foreground">Loading umpire assignments…</p>
        : !loadingAssignments && assignments.length === 0 ? <p className="text-sm text-muted-foreground">No umpire invitations for today or later.</p>
        : <div className="space-y-2">
          {assignments.map(assignment => <Card key={assignment.id} className={String(assignment.id) === assignmentId ? 'border-brand-accent/50' : ''}>
            <CardContent className="flex min-w-0 flex-col gap-2 p-3 sm:flex-row sm:items-center sm:justify-between">
              <button type="button" className="min-w-0 text-left" onClick={() => setAssignmentId(String(assignment.id))}>
                <p className="break-words font-semibold">{assignment.tournamentName} · {assignment.court}</p>
                <p className="text-sm text-muted-foreground">{assignment.day} · {assignment.status}</p>
              </button>
              {assignment.status === 'invited' && <div className="flex gap-2 max-sm:*:flex-1">
                <Button size="sm" onClick={() => accept('accept', assignment.id)}>Accept</Button>
                <Button size="sm" variant="outline" onClick={() => accept('decline', assignment.id)}>Decline</Button>
              </div>}
            </CardContent>
          </Card>)}
        </div>}
      {assignmentId && selectedAssignment?.status === 'active' && <Card>
        <CardHeader><CardTitle className="text-base">Unlock assigned court</CardTitle></CardHeader>
        <CardContent>
          <form className="grid max-w-xl gap-3" onSubmit={unlock} noValidate>
            <Input autoComplete="name" aria-label="Your name" placeholder="Enter your full name" value={name} onChange={event => setName(event.target.value)} />
            <Input inputMode="numeric" autoComplete="one-time-code" aria-label="Six-digit court code"
              placeholder="6-digit court code" value={code} onChange={event => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))} />
            <Button type="submit" disabled={busy || code.length !== 6 || !name.trim()}>{busy ? 'Checking…' : 'Unlock court'}</Button>
          </form>
        </CardContent>
      </Card>}
      {selectedAssignment?.status === 'invited' && <p className="text-sm text-muted-foreground">Accept this assignment before entering its code.</p>}
    </> : <div className="space-y-4">
      {error && !selectedMatch && <p role="alert" className="flex flex-wrap items-center gap-2 text-sm text-destructive">
        {error}<Button size="sm" variant="outline" onClick={reloadDashboard}>Reload current score</Button>
      </p>}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="break-words font-semibold">{dashboard.tournament} · {dashboard.assignment.court} · {dashboard.assignment.day}</p>
          <p className="text-sm text-muted-foreground">Court matches for this day only.</p>
        </div>
        <Button size="sm" variant="outline" onClick={async () => { setDashboard(null); await loadAssignments(); }}>Lock screen</Button>
      </div>
      {dashboard.matches.length === 0 ? <p className="text-sm text-muted-foreground">No matches scheduled on this court today.</p>
        : <div className="grid min-w-0 gap-4 lg:grid-cols-2">
          {dashboard.matches.map(match => {
            const selected = String(match.id) === String(matchId);
            return <MatchCard key={match.id} match={match} category={match.category} selected={selected} compact>
              <Button size="sm" className="w-full" variant={selected ? 'default' : 'outline'} aria-pressed={selected}
                onClick={() => { setMatchId(String(match.id)); setEditing(false); }}>
                {selected ? 'Selected' : match.status === 'completed' ? 'Review result' : 'Score this match'}
              </Button>
            </MatchCard>;
          })}
        </div>}

      {selectedMatch && <Card className="border-brand-accent/40">
        <CardHeader><CardTitle className="text-base">{selectedMatch.round} · {selectedMatch.matchNumber}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <p className="break-words text-sm text-muted-foreground">{selectedMatch.sides.map(side => `${side.names.join(' / ')} · ${side.team}`).join(' vs ')}</p>
          {['scheduled', 'live'].includes(selectedMatch.status) && <div className="flex flex-wrap gap-2">
            {['A', 'B'].map((side, index) => <Button key={side} size="sm" variant="outline" disabled={busy} onClick={async () => {
              if (await requestConfirm({ title: 'Record withdrawal?', message: `Record ${sideLabel(selectedMatch, index)} as withdrawn from this match and award the opponent the win?`, confirmLabel: 'Record withdrawal', tone: 'danger' })) {
                request('withdraw', { losingSide: side });
              }
            }}>Withdraw side {side}</Button>)}
          </div>}
          {editing ? <ResultEditor key={selectedMatch.id} match={selectedMatch} correction={selectedMatch.status === 'completed'}
            busy={busy} onSave={saveResult} onCancel={() => setEditing(false)} />
            : selectedMatch.sides.every(side => side.players.length) && <Button size="sm" variant="outline" disabled={busy}
              onClick={() => setEditing(true)}>{selectedMatch.status === 'completed' ? 'Correct result' : 'Enter final score manually'}</Button>}
          {selectedMatch.status === 'scheduled' && !selectedMatch.scoreState && !selectedMatch.defaultDueAt && (
            <div className="space-y-2">
              <Button className="min-h-14 w-full text-lg" disabled={busy} onClick={() => request('start', {})}>Start match</Button>
              <p className="text-xs text-muted-foreground">If a side is absent, start defaulting time at the scheduled time.</p>
              <AbsentControls match={selectedMatch} busy={busy} onStart={body => request('startDefault', body)} />
            </div>
          )}
          {selectedMatch.status === 'live' && selectedMatch.scoreState && <Button size="sm" variant="outline" disabled={busy}
            onClick={() => request('start', {})}>Resume saved match</Button>}
          {warning && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900" role="status">{warning}</p>}
          {selectedMatch.status === 'live' && !selectedMatch.scoreState && <CoinToss
            match={selectedMatch} assignmentId={assignmentId} busy={busy}
            onSave={values => request('coinToss', values)} />}
          {selectedMatch.status === 'live' && selectedMatch.scoreState && dashboard.sport === 'pickleball' && <PickleballScoreboard
            match={selectedMatch} rules={dashboard.pickleballRules} busy={busy} request={request} />}
          {selectedMatch.status === 'live' && selectedMatch.scoreState && dashboard.sport !== 'pickleball' && <>
            <div className="rounded-xl bg-muted/30 p-4 text-center">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Game {selectedMatch.scoreState.currentGame}</p>
              <p className="my-2 font-display text-5xl font-bold tabular-nums">{score.a} – {score.b}</p>
              <p className="break-words text-sm text-muted-foreground">
                Server: {server ?? '—'} · Receiver: {receiver ?? '—'} · Service court: {court}
              </p>
              <p className="mt-2 break-words text-xs text-muted-foreground">
                Games: {selectedMatch.scoreState.games.map(game => `${game.a}-${game.b}`).join(' · ')}
              </p>
            </div>
            {selectedMatch.scoreState.prompt && <div className="rounded-lg border border-amber-300 bg-amber-50 p-3">
              <p className="font-semibold text-amber-900">
                {selectedMatch.scoreState.prompt === 'interval' ? 'Interval at 11' :
                  selectedMatch.scoreState.prompt === 'change_ends' ? 'Change ends at 11' :
                    selectedMatch.scoreState.prompt === 'next_game' ? 'Next game: sides switch ends' : 'Match winner determined'}
              </p>
              {selectedMatch.scoreState.prompt !== 'match_complete' && <Button size="sm" className="mt-2"
                disabled={busy} onClick={() => request('resolvePrompt', {})}>Continue</Button>}
            </div>}
            <div className="grid grid-cols-2 gap-3">
              <Button className="min-h-20 text-2xl" disabled={busy || Boolean(selectedMatch.scoreState.prompt)}
                onClick={() => request('point', { side: 'A' })}>+ Side A</Button>
              <Button className="min-h-20 text-2xl" disabled={busy || Boolean(selectedMatch.scoreState.prompt)}
                onClick={() => request('point', { side: 'B' })}>+ Side B</Button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Button size="lg" variant="outline" className="min-h-14" disabled={busy} onClick={() => request('undo', {})}>Undo last point</Button>
              {selectedMatch.scoreState.matchWinnerSide && <Button size="lg" className="min-h-14" disabled={busy}
                onClick={() => request('complete', {})}>Confirm completion</Button>}
            </div>
            <div className="flex flex-wrap gap-2">
              {['A', 'B'].map(side => <Button key={side} size="sm" variant="outline" disabled={busy} onClick={() => setRetireSide(side)}>Retire side {side}</Button>)}
              {!selectedMatch.defaultDueAt && (
                <Button size="sm" variant="outline" disabled={busy} onClick={() => setAbsentPicker(pick => !pick)}>
                  {absentPicker ? 'Hide absent options' : 'Side absent'}
                </Button>
              )}
            </div>
            {absentPicker && !selectedMatch.defaultDueAt && (
              <AbsentControls match={selectedMatch} busy={busy} onStart={body => { setAbsentPicker(false); request('startDefault', body); }} />
            )}
          </>}
          {selectedMatch.defaultDueAt && <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-center">
            <p className="font-semibold text-amber-900">Defaulting timer: {tick
              ? `${Math.max(0, Math.ceil((new Date(selectedMatch.defaultDueAt) - tick) / 1000))} seconds`
              : 'Defaulting time started'}</p>
            {(() => {
              const absentIds = (selectedMatch.defaultAbsentPlayerIds ?? []).map(String);
              const names = [];
              for (const side of selectedMatch.sides ?? []) {
                for (const player of side.players ?? []) {
                  if (absentIds.includes(String(player.id))) names.push(player.name);
                }
              }
              const label = names.length ? names.join(' & ') : null;
              return label ? <p className="mt-1 text-sm text-amber-900">Absent: {label}</p> : null;
            })()}
            <div className="mt-2 flex flex-wrap justify-center gap-2">
              <Button size="sm" variant="outline" disabled={busy} onClick={() => request('arriveDefault', {})}>Player arrived</Button>
              <Button size="sm" disabled={busy || new Date(selectedMatch.defaultDueAt) > new Date(tick)}
                onClick={() => request('finalizeDefault', {})}>Record default result</Button>
            </div>
          </div>}
          {(busy || saved || error) && <p className="text-sm" role={error ? 'alert' : 'status'}>
            {busy ? 'Saving score…' : error || saved}
          </p>}
          {error && <Button size="sm" variant="outline" disabled={busy}
            onClick={() => retryAction
              ? request(retryAction.action, retryAction.body, retryAction.sequence)
              : reloadDashboard()}>
            {retryAction ? 'Retry last action safely' : 'Reload current score'}
          </Button>}
        </CardContent>
      </Card>}
    </div>}
  </Page>;
}
