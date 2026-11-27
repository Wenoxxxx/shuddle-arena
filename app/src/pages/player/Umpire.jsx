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
import { CoinToss, MatchCheckIn } from './UmpireSetup';

const sideLabel = (match, index) => match.sides?.[index]?.names?.join(' / ') || `Side ${index ? 'B' : 'A'}`;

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
  const busyRef = useRef(false);
  const restoredRef = useRef(false);

  const selectedMatch = useMemo(
    () => dashboard?.matches?.find(match => String(match.id) === String(matchId)) ?? null,
    [dashboard, matchId],
  );
  const courtAssignments = assignments.filter(item => item.status === 'active' && item.tournamentCourtId);
  const selectedAssignment = courtAssignments.find(item => String(item.id) === assignmentId);

  const loadAssignments = useCallback(async () => {
    setLoadingAssignments(true);
    try {
      const result = await umpirePlayerApi.mine();
      const items = result?.data ?? [];
      setAssignments(items);
      setAssignmentId(current => {
        const courts = items.filter(item => item.status === 'active' && item.tournamentCourtId);
        if (courts.some(item => String(item.id) === current)) return current;
        return courts.length ? String(courts[0].id) : '';
      });
      setAssignmentError('');
    } catch (failure) { setAssignmentError(failure.message); }
    finally { setLoadingAssignments(false); }
  }, []);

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
    const accepting = action === 'accept';
    if (busyRef.current || !await requestConfirm({
      title: accepting ? 'Accept umpire invitation?' : 'Decline umpire invitation?',
      message: accepting ? 'Tell the organizer you are available to officiate.' : 'Tell the organizer you are declining this assignment.',
      confirmLabel: accepting ? 'Accept invitation' : 'Decline invitation',
    })) return;
    busyRef.current = true;
    setBusy(true);
    try {
      await umpirePlayerApi[action](id);
      toast.success(action === 'accept' ? 'Umpire invitation accepted' : 'Invitation declined');
      await loadAssignments();
    } catch (failure) { toast.error(failure.message); }
    finally { busyRef.current = false; setBusy(false); }
  }

  async function request(action, body, sequence = selectedMatch?.scoreSequence ?? 0) {
    if (!selectedMatch || busyRef.current) return;
    const confirmation = {
      start: selectedMatch.status === 'live'
        ? ['Resume the match?', 'Open the saved score for this match.', 'Resume match']
        : ['Start the match?', 'Mark this match live and continue to the coin toss.', 'Start match'],
      startDefault: ['Start the no-show timer?', 'Begin the countdown for the selected absent players.', 'Start timer'],
      arriveDefault: ['Update match attendance?', 'Record the selected attendance for this match.', 'Update attendance'],
      coinToss: ['Save the coin toss?', 'Use the selected server, receiver and court ends to start scoring.', 'Save coin toss'],
      point: ['Record this rally?', `Award the rally to ${sideLabel(selectedMatch, body.side === 'A' ? 0 : 1)}.`, 'Record rally'],
      timeout: ['Record a timeout?', `Use a timeout for ${sideLabel(selectedMatch, body.side === 'A' ? 0 : 1)}.`, 'Record timeout'],
      undo: ['Undo the last scoring action?', 'Restore the score and service state from before the last action.', 'Undo action'],
      complete: ['Complete this match?', 'Save the final result and update tournament standings and advancement.', 'Complete match'],
    }[action];
    if (confirmation) {
      const [title, message, confirmLabel] = confirmation;
      if (!await requestConfirm({ title, message, confirmLabel })) return;
    }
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
      return true;
    } catch (failure) {
      if (failure.status === 409 || failure.code === 'OUT_OF_ORDER') {
        setRetryAction(null);
        await reloadDashboard();
        setError(failure.code === 'OUT_OF_ORDER' ? 'Score changed on the server. Reloaded current score; retry your action.' : failure.message);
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
    <PageHeader eyebrow="Community" title="Umpire area" description="Your assigned matches. All times use Asia/Manila." />
    {!dashboard ? <>
      {assignmentError && <p role="alert" className="flex flex-wrap items-center gap-2 text-sm text-destructive">
        {assignmentError}<Button size="sm" variant="outline" onClick={loadAssignments}>Retry</Button>
      </p>}
      {error && <p role="alert" className="flex flex-wrap items-center gap-2 text-sm text-destructive">
        {error}<Button size="sm" variant="outline" onClick={() => setError('')}>Dismiss</Button>
      </p>}
      {loadingAssignments && assignments.length === 0 ? <p role="status" className="text-sm text-muted-foreground">Loading umpire assignments…</p>
        : !loadingAssignments && assignments.length === 0 ? <p className="text-sm text-muted-foreground">No umpire invitations for today or later.</p>
        : assignments.filter(assignment => assignment.status === 'invited').map(assignment => <Card key={assignment.id}>
          <CardContent className="flex min-w-0 flex-col gap-2 p-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="break-words font-semibold">{assignment.tournamentName}</p>
            <div className="flex gap-2 max-sm:*:flex-1">
              <Button size="sm" disabled={busy} onClick={() => accept('accept', assignment.id)}>Accept</Button>
              <Button size="sm" variant="outline" disabled={busy} onClick={() => accept('decline', assignment.id)}>Decline</Button>
            </div>
          </CardContent>
        </Card>)}
      {assignments.some(item => item.status === 'active' && !item.tournamentCourtId) &&
        <p className="text-sm text-muted-foreground">Waiting for the organizer to assign you to a match.</p>}
      {selectedAssignment && <Card>
        <CardHeader><CardTitle className="text-base">Unlock assigned court</CardTitle></CardHeader>
        <CardContent>
          <form className="grid max-w-xl gap-3" onSubmit={unlock} noValidate>
            {courtAssignments.length > 1 && <label className="grid gap-1 text-sm">Assignment
              <select className="h-10 rounded-lg border border-border bg-background px-3" value={assignmentId} onChange={event => {
                setAssignmentId(event.target.value);
                setCode('');
                setError('');
              }}>
                {courtAssignments.map(item => <option key={item.id} value={String(item.id)}>
                  {item.tournamentName} · {item.court} · {item.day}
                </option>)}
              </select>
            </label>}
            <p className="text-sm text-muted-foreground">Enter the code from your notifications or ask the organizer for it.</p>
            <Input inputMode="numeric" autoComplete="one-time-code" aria-label="Six-digit court code" autoFocus
              placeholder="6-digit court code" value={code} onChange={event => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))} />
            <Button type="submit" disabled={busy || code.length !== 6}>{busy ? 'Checking…' : 'Unlock court'}</Button>
          </form>
        </CardContent>
      </Card>}
    </> : <div className="space-y-4">
      {error && !selectedMatch && <p role="alert" className="flex flex-wrap items-center gap-2 text-sm text-destructive">
        {error}<Button size="sm" variant="outline" onClick={reloadDashboard}>Reload current score</Button>
      </p>}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="break-words font-semibold">{dashboard.tournament} · {dashboard.assignment.court} · {dashboard.assignment.day}</p>
          <p className="text-sm text-muted-foreground">Your matches for this day.</p>
        </div>
        {!(selectedMatch && ['scheduled', 'live'].includes(selectedMatch.status)) && (
          <Button size="sm" variant="outline" onClick={async () => { setDashboard(null); await loadAssignments(); }}>Lock screen</Button>
        )}
      </div>
      {selectedMatch && ['scheduled', 'live'].includes(selectedMatch.status) ? null
      : dashboard.matches.length === 0 ? <p className="text-sm text-muted-foreground">You have no assigned matches today.</p>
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
      {selectedMatch && <Card className={selectedMatch.scoreState
        ? 'border-brand-accent/40'
        : 'mx-auto w-full max-w-[720px] rounded-[14px] border-brand-accent/25 bg-card [--card-spacing:--spacing(5)]'}>
        {!(selectedMatch.status === 'live' && selectedMatch.scoreState) && <CardHeader className="flex flex-row items-start justify-between gap-3">
          <div className="min-w-0">
            <CardTitle className="text-xl">{selectedMatch.round} · {selectedMatch.matchNumber}</CardTitle>
            <p className="mt-1 break-words text-sm text-muted-foreground">{selectedMatch.sides.map(side => side.names.join(' / ')).join(' vs ')}</p>
          </div>
          {['scheduled', 'live'].includes(selectedMatch.status) && <details className="relative shrink-0">
            <summary aria-label="More actions" className="grid size-12 cursor-pointer list-none place-items-center rounded-lg border text-2xl hover:bg-muted [&::-webkit-details-marker]:hidden">⋯</summary>
            <div className="absolute right-0 z-10 mt-2 grid w-64 gap-1 rounded-lg border bg-card p-1.5 shadow-lg">
              {['A', 'B'].map((side, index) => <Button key={side} type="button" variant="ghost" disabled={busy}
                className="h-auto justify-start whitespace-normal text-left text-destructive" onClick={async event => {
                  event.currentTarget.closest('details').open = false;
                  if (await requestConfirm({ title: 'Record withdrawal?', message: `Record ${sideLabel(selectedMatch, index)} as withdrawn from this match and award the opponent the win?`, confirmLabel: 'Record withdrawal', tone: 'danger' })) {
                    request('withdraw', { losingSide: side });
                  }
                }}>Withdraw {sideLabel(selectedMatch, index)}</Button>)}
            </div>
          </details>}
        </CardHeader>}
        <CardContent className="space-y-4">
          {selectedMatch.status === 'scheduled' && <MatchCheckIn key={selectedMatch.id} match={selectedMatch}
            timerMinutes={dashboard.defaultTimerMinutes ?? 5} busy={busy} onStartTimer={body => request('startDefault', body)}
            onAttendance={body => request('arriveDefault', body)} onContinue={() => request('start', {})}
            onFinalize={() => request('finalizeDefault', {})} />}
          {selectedMatch.status === 'live' && selectedMatch.scoreState && <Button size="sm" variant="outline" disabled={busy}
            onClick={() => request('start', {})}>Resume saved match</Button>}
          {warning && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900" role="status">{warning}</p>}
          {selectedMatch.status === 'live' && !selectedMatch.scoreState && <CoinToss
            key={selectedMatch.id} match={selectedMatch} busy={busy}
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
          {(selectedMatch.scoreState || selectedMatch.status === 'completed') && <PointLog matchId={selectedMatch.id} />}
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
