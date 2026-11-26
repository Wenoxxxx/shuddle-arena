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
import CourtScorer from '../../components/tournament/CourtScorer';
import PointLog from '../../components/tournament/PointLog';
import { useConfirm } from '../../hooks/use-confirm';
import PromptDialog from '../../components/shared/PromptDialog';

function CoinToss({ match, assignmentId, onSave, busy }) {
  const [servingTeam, setServingTeam] = useState('A');
  const [serverPlayerId, setServerPlayerId] = useState(() => singlePlayer('A'));
  const [receiverPlayerId, setReceiverPlayerId] = useState(() => singlePlayer('B'));
  const [endA, setEndA] = useState('near');
  function teamPlayers(side) {
    return match.sides[side === 'A' ? 0 : 1].players ?? [];
  }
  function singlePlayer(side) {
    const players = teamPlayers(side);
    return players.length === 1 ? String(players[0].id) : '';
  }
  const otherTeam = servingTeam === 'A' ? 'B' : 'A';
  const pickTeam = team => {
    setServingTeam(team);
    setServerPlayerId(singlePlayer(team));
    setReceiverPlayerId(singlePlayer(team === 'A' ? 'B' : 'A'));
  };
  const teamSection = team => {
    const serves = servingTeam === team;
    const players = teamPlayers(team);
    return <div className={`grid gap-2 rounded-xl border p-3 ${serves ? 'border-brand-accent/60 bg-brand-accent/5' : 'border-border'}`}>
      <p className="text-sm font-semibold">Team {team}{serves ? ' \u00b7 Serves first' : ' \u00b7 Receives'}{team !== servingTeam && ' (automatic)'}</p>
      <div className="flex flex-wrap gap-2" role="group" aria-label={`Team ${team} serves first`}>
        {['A', 'B'].map(option => <Button key={option} type="button" size="sm"
          variant={servingTeam === option ? 'default' : 'outline'} disabled={busy}
          aria-pressed={servingTeam === option} onClick={() => pickTeam(option)}>
          {option === team ? `Team ${team} serves` : `Team ${option} serves`}
        </Button>)}
      </div>
      <label className="grid gap-1 text-sm">Who serves{serves ? '' : ' (other team serves)'}
        <select required={serves} disabled={!serves || busy} className="h-10 rounded-lg border border-border bg-background px-3" value={serves ? serverPlayerId : ''}
          onChange={event => setServerPlayerId(event.target.value)}>
          <option value="">{serves ? 'Choose player' : 'Other team serves'}</option>
          {players.map(player => <option key={player.id} value={player.id}>{player.name}</option>)}
        </select>
      </label>
    </div>;
  };
  return <form className="space-y-3 rounded-xl border border-border p-3" noValidate onSubmit={event => {
    event.preventDefault();
    onSave({ assignmentId, expectedSequence: match.scoreSequence, serverSide: servingTeam, serverPlayerId, receiverPlayerId, endA });
  }}>
    <p className="font-semibold">Coin toss</p>
    <div className="grid gap-2 sm:grid-cols-2">
      {teamSection('A')}
      {teamSection('B')}
    </div>
    <div className="grid gap-2 sm:grid-cols-2">
      <label className="grid gap-1 text-sm">Side A starts on
        <select className="h-10 rounded-lg border border-border bg-background px-3" value={endA} onChange={event => setEndA(event.target.value)}>
          <option value="near">Left</option>
          <option value="far">Right</option>
        </select>
      </label>
      <label className="grid gap-1 text-sm">First receiver (Team {otherTeam})
        <select required className="h-10 rounded-lg border border-border bg-background px-3" value={receiverPlayerId}
          onChange={event => setReceiverPlayerId(event.target.value)}>
          <option value="">Choose player</option>
          {teamPlayers(otherTeam).map(player => <option key={player.id} value={player.id}>{player.name}</option>)}
        </select>
      </label>
    </div>
    <Button type="submit" disabled={busy || !serverPlayerId || !receiverPlayerId}>Save coin toss</Button>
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



export default function UmpirePage() {
  const [assignments, setAssignments] = useState([]);
  const [assignmentId, setAssignmentId] = useState('');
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
  const [warning, setWarning] = useState('');
  const [tick, setTick] = useState(0);
  const busyRef = useRef(false);
  const restoredRef = useRef(false);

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
    if (restoredRef.current || dashboard) return undefined;
    const open = assignments.find(item => item.status === 'active' && item.unlockedAt);
    if (!open) return undefined;
    restoredRef.current = true;
    let live = true;
    umpirePlayerApi.dashboard(String(open.id)).then(result => {
      if (!live || !result?.data) return;
      const next = result.data.matches?.find(match => ['scheduled', 'live'].includes(match.status));
      if (!next) return;
      setAssignmentId(String(open.id));
      setMatchId(String(next.id));
      setDashboard(result.data);
    }).catch(() => {});
    return () => { live = false; };
  }, [assignments, dashboard]);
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
      const result = await umpirePlayerApi.unlock({ assignmentId, code });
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
      if (['complete', 'withdraw', 'retire'].includes(action)) {
        setDashboard(null);
        setMatchId('');
        setSaved('');
        await loadAssignments();
      } else {
        await reloadDashboard();
      }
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
            <Input inputMode="numeric" autoComplete="one-time-code" aria-label="Six-digit court code" autoFocus
              placeholder="6-digit court code" value={code} onChange={event => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))} />
            <Button type="submit" disabled={busy || code.length !== 6}>{busy ? 'Checking…' : 'Unlock court'}</Button>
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
        {!(selectedMatch && ['scheduled', 'live'].includes(selectedMatch.status)) && (
          <Button size="sm" variant="outline" onClick={async () => { setDashboard(null); await loadAssignments(); }}>Lock screen</Button>
        )}
      </div>
      {selectedMatch && ['scheduled', 'live'].includes(selectedMatch.status) ? null
      : dashboard.matches.length === 0 ? <p className="text-sm text-muted-foreground">No matches scheduled on this court today.</p>
        : <div className="grid min-w-0 gap-4 lg:grid-cols-2">
          {dashboard.matches.map(match => {
            const selected = String(match.id) === String(matchId);
            return <MatchCard key={match.id} match={match} category={match.category} selected={selected} compact>
              <Button size="sm" className="w-full" variant={selected ? 'default' : 'outline'} aria-pressed={selected}
                onClick={() => setMatchId(String(match.id))}>
                {selected ? 'Selected' : match.status === 'completed' ? 'Review result' : 'Score this match'}
              </Button>
            </MatchCard>;
          })}
        </div>}

      {selectedMatch && ['scheduled', 'live'].includes(selectedMatch.status) && (
        <p className="rounded-lg bg-muted/40 p-2 text-center text-xs text-muted-foreground">Locked to this match until it ends.</p>
      )}
      {selectedMatch && <Card className="border-brand-accent/40">
        {!(selectedMatch.status === 'live' && selectedMatch.scoreState) && <CardHeader><CardTitle className="text-base">{selectedMatch.round} · {selectedMatch.matchNumber}</CardTitle></CardHeader>}
        <CardContent className="space-y-4">
          {!(selectedMatch.status === 'live' && selectedMatch.scoreState) && <p className="break-words text-sm text-muted-foreground">{selectedMatch.sides.map(side => `${side.names.join(' / ')} · ${side.team}`).join(' vs ')}</p>}
          {selectedMatch.status === 'scheduled' && <div className="flex flex-wrap gap-2">
            {['A', 'B'].map((side, index) => <Button key={side} size="sm" variant="outline" disabled={busy} onClick={async () => {
              if (await requestConfirm({ title: 'Record withdrawal?', message: `Record ${sideLabel(selectedMatch, index)} as withdrawn from this match and award the opponent the win?`, confirmLabel: 'Record withdrawal', tone: 'danger' })) {
                request('withdraw', { losingSide: side });
              }
            }}>Withdraw side {side}</Button>)}
          </div>}
          {selectedMatch.status === 'scheduled' && !selectedMatch.scoreState && !selectedMatch.defaultDueAt && (
            <div className="space-y-2">
              <p className="font-semibold">Are all players present?</p>
              <Button className="min-h-14 w-full text-lg" disabled={busy} onClick={() => request('start', {})}>All present — start match</Button>
              <p className="text-xs text-muted-foreground">If a side is absent, start defaulting time at the scheduled time.</p>
              <AbsentControls match={selectedMatch} busy={busy} onStart={body => request('startDefault', body)} />
            </div>
          )}
          {selectedMatch.status === 'live' && selectedMatch.scoreState && <Button size="sm" variant="outline" disabled={busy}
            onClick={() => request('start', {})}>Resume saved match</Button>}
          {warning && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900" role="status">{warning}</p>}
          {selectedMatch.status === 'live' && !selectedMatch.scoreState && <CoinToss
            key={selectedMatch.id} match={selectedMatch} assignmentId={assignmentId} busy={busy}
            onSave={values => request('coinToss', values)} />}
          {selectedMatch.status === 'live' && selectedMatch.scoreState && dashboard.sport === 'pickleball' && <PickleballScoreboard
            match={selectedMatch} rules={dashboard.pickleballRules} busy={busy} request={request} />}
          {selectedMatch.status === 'live' && selectedMatch.scoreState && dashboard.sport !== 'pickleball' && <>
            <CourtScorer match={selectedMatch} scoreState={selectedMatch.scoreState} busy={busy}
              onPoint={side => request('point', { side })}
              onUndo={() => request('undo', {})}
              onComplete={() => request('complete', {})}
              onContinuePrompt={() => request('resolvePrompt', {})} />
            <div className="flex flex-wrap gap-2">
              {['A', 'B'].map(side => <Button key={side} size="sm" variant="outline" disabled={busy} onClick={() => setRetireSide(side)}>Retire side {side}</Button>)}
            </div>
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
          <PointLog matchId={selectedMatch.id} />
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
