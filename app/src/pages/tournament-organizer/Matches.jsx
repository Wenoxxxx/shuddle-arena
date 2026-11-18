import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import Pager from '../../components/shared/Pager';
import SubTabs, { useTabParam } from '../../components/shared/SubTabs';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/card';
import { Input } from '../../components/ui/input';
import { tournamentApi, schedulingApi, umpireManagerApi } from '../../lib/api';
import { useEditLock } from '../../hooks/use-edit-lock';
import EditLockNotice from '../../components/shared/EditLockNotice';

const PAGE_SIZE = 20;
const manilaToday = () => new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit',
}).format(new Date());
const manilaTime = value => value ? new Intl.DateTimeFormat('en-PH', {
  timeZone: 'Asia/Manila', dateStyle: 'medium', timeStyle: 'short',
}).format(new Date(value)) : 'Unscheduled';

function Paged({ page, total, onChange }) {
  const count = Math.max(1, Math.ceil((total ?? 0) / PAGE_SIZE));
  return <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
    <span>Page {page} of {count} · {total ?? 0} items</span>
    <Pager page={page - 1} pageCount={count} label={`Page ${page} of ${count}`}
      onPrev={() => onChange(Math.max(1, page - 1))}
      onNext={() => onChange(Math.min(count, page + 1))} />
  </div>;
}

function ResultEditor({ match, onSave, onCancel, saving, correction = false }) {
  const [outcomeType, setOutcomeType] = useState(match.outcomeType ?? 'NORMAL');
  const [winnerSide, setWinnerSide] = useState('A');
  const [reason, setReason] = useState('');
  const lock = useEditLock('match', match.id);
  const [games, setGames] = useState(match.score?.length ? match.score : [{ a: 21, b: 0 }, { a: 21, b: 0 }]);
  const setGame = (index, side, value) => setGames(current => current.map((game, i) => i === index ? { ...game, [side]: Number(value) } : game));
  return <form className="mt-3 grid gap-3 rounded-lg border border-border p-3" onSubmit={event => {
    event.preventDefault();
    onSave({ outcomeType, winnerSide: outcomeType === 'DOUBLE_DEFAULT' ? undefined : winnerSide, games: outcomeType === 'NORMAL' ? games : undefined, reason });
  }}>
    <EditLockNotice lock={lock} />
    <div className="grid gap-2 sm:grid-cols-2">
      <label className="grid gap-1 text-sm">Outcome
        <select className="h-10 rounded-lg border border-border bg-background px-3" value={outcomeType} onChange={event => setOutcomeType(event.target.value)}>
          {['NORMAL', 'WALKOVER', 'RETIRED', 'DISQUALIFIED', 'DOUBLE_DEFAULT'].map(value => <option key={value}>{value}</option>)}
        </select>
      </label>
      {outcomeType !== 'DOUBLE_DEFAULT' && <label className="grid gap-1 text-sm">Winner
        <select className="h-10 rounded-lg border border-border bg-background px-3" value={winnerSide} onChange={event => setWinnerSide(event.target.value)}>
          <option value="A">{match.sides?.[0]?.names?.join(' / ') || match.sides?.[0]?.name || 'Side A'}</option>
          <option value="B">{match.sides?.[1]?.names?.join(' / ') || match.sides?.[1]?.name || 'Side B'}</option>
        </select>
      </label>}
    </div>
    {outcomeType === 'NORMAL' && <div className="space-y-2">
      <p className="text-xs font-medium text-muted-foreground">Per-game scores</p>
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
    <Input aria-label="Result note" placeholder="Optional result note" value={reason} onChange={event => setReason(event.target.value)} />
    {correction && <p className="text-sm text-amber-700">Standings and later knockout matches are recalculated. If a later match already started, you will be asked to confirm a reset.</p>}
    <div className="flex flex-wrap gap-2">
      <Button size="sm" disabled={saving || !lock.canEdit}>{saving ? 'Saving…' : correction ? 'Save correction' : 'Record result'}</Button>
      <Button size="sm" type="button" variant="outline" onClick={onCancel}>Cancel</Button>
    </div>
  </form>;
}

export default function MatchesPage() {
  const [tab, setTab] = useTabParam('matchesTab', 'live');
  const [tournaments, setTournaments] = useState([]);
  const [tournamentId, setTournamentId] = useState('');
  const [matches, setMatches] = useState([]);
  const [matchMeta, setMatchMeta] = useState(null);
  const [assignments, setAssignments] = useState([]);
  const [assignmentMeta, setAssignmentMeta] = useState(null);
  const [courts, setCourts] = useState([]);
  const [day, setDay] = useState(manilaToday());
  const [courtId, setCourtId] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [assignmentPage, setAssignmentPage] = useState(1);
  const [playerQuery, setPlayerQuery] = useState('');
  const [players, setPlayers] = useState([]);
  const [selectedPlayer, setSelectedPlayer] = useState(null);
  const [eligibility, setEligibility] = useState(null);
  const [confirmEliminated, setConfirmEliminated] = useState(false);
  const [reassignId, setReassignId] = useState('');
  const [issuedCode, setIssuedCode] = useState('');
  const [issuedAssignmentId, setIssuedAssignmentId] = useState('');
  const [editingMatch, setEditingMatch] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);

  const loadMatches = useCallback(async () => {
    if (!tournamentId) return;
    const result = await umpireManagerApi.matches({
      tournamentId, page, limit: PAGE_SIZE, ...(status ? { status } : {}),
    });
    setMatches(result?.data ?? []);
    setMatchMeta(result?.meta ?? null);
  }, [tournamentId, page, status]);

  const loadAssignments = useCallback(async () => {
    if (!tournamentId) return;
    const result = await umpireManagerApi.assignments(tournamentId, {
      page: assignmentPage, limit: PAGE_SIZE, day, ...(courtId ? { courtId } : {}),
    });
    setAssignments(result?.data ?? []);
    setAssignmentMeta(result?.meta ?? null);
  }, [tournamentId, assignmentPage, day, courtId]);

  const loadCourts = useCallback(async () => {
    if (!tournamentId) return;
    const result = await schedulingApi.manager(tournamentId, { page: 1, limit: 1 });
    setCourts(result?.data?.courts ?? []);
  }, [tournamentId]);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      await Promise.all([loadMatches(), loadAssignments(), loadCourts()]);
    } catch (error) { toast.error(error.message); }
    finally { setLoading(false); }
  }, [loadMatches, loadAssignments, loadCourts]);

  useEffect(() => {
    let active = true;
    tournamentApi.mine().then(result => {
      if (!active) return;
      const items = (result?.data ?? []).filter(item => ['open', 'closed', 'ongoing', 'completed'].includes(item.status));
      setTournaments(items);
      setTournamentId(items[0]?._id ?? '');
    }).catch(error => toast.error(error.message)).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    const timer = window.setTimeout(reload, 0);
    return () => window.clearTimeout(timer);
  }, [reload]);

  useEffect(() => {
    if (playerQuery.trim().length < 2 || !tournamentId || tab !== 'umpires') return undefined;
    let active = true;
    const timer = window.setTimeout(() => {
      umpireManagerApi.players(tournamentId, { q: playerQuery.trim(), page: 1, limit: 10 })
        .then(result => { if (active) setPlayers(result?.data ?? []); })
        .catch(error => { if (active) toast.error(error.message); });
    }, 250);
    return () => { active = false; window.clearTimeout(timer); };
  }, [playerQuery, tournamentId, tab]);

  useEffect(() => {
    if (!selectedPlayer || !tournamentId || !courtId || !day) return undefined;
    let active = true;
    umpireManagerApi.eligibility(tournamentId, { playerId: selectedPlayer.id, courtId, day })
      .then(result => { if (active) setEligibility(result?.data ?? null); })
      .catch(error => {
        if (active) {
          setEligibility(error.details ?? null);
          toast.error(error.message);
        }
      });
    return () => { active = false; };
  }, [selectedPlayer, tournamentId, courtId, day]);

  async function assignUmpire() {
    if (!selectedPlayer || !courtId) return;
    setBusy(true);
    try {
      const result = await umpireManagerApi.invite(tournamentId, {
        playerId: selectedPlayer.id, tournamentCourtId: courtId, day, confirmEliminated,
      });
      setIssuedCode(result.data.code);
      setIssuedAssignmentId(String(result.data.assignment.id));
      setSelectedPlayer(null);
      setPlayerQuery('');
      setPlayers([]);
      setEligibility(null);
      setConfirmEliminated(false);
      await loadAssignments();
    } catch (error) { toast.error(error.message); }
    finally { setBusy(false); }
  }

  async function regenerate(assignment, reassign = false) {
    setBusy(true);
    try {
      const result = await umpireManagerApi.regenerate(tournamentId, assignment.id, {
        ...(reassign && selectedPlayer ? { playerId: selectedPlayer.id } : {}),
        confirmEliminated,
      });
      setIssuedCode(result.data.code);
      setIssuedAssignmentId(String(result.data.assignment.id));
      setReassignId('');
      setSelectedPlayer(null);
      setPlayerQuery('');
      setEligibility(null);
      setConfirmEliminated(false);
      await loadAssignments();
    } catch (error) { toast.error(error.message); }
    finally { setBusy(false); }
  }

  async function revoke(assignmentId) {
    setBusy(true);
    try {
      await umpireManagerApi.revoke(tournamentId, assignmentId);
      toast.success('Umpire assignment revoked');
      await loadAssignments();
    } catch (error) { toast.error(error.message); }
    finally { setBusy(false); }
  }

  async function saveResult(match, body, correction) {
    setBusy(true);
    try {
      const send = payload => (correction ? umpireManagerApi.correct(match.id, payload) : umpireManagerApi.result(match.id, payload));
      let payload = body;
      let result;
      for (;;) {
        try {
          result = await send(payload);
          break;
        } catch (error) {
          const lines = (error.details?.matches ?? []).map(item => `• ${item.gameNumber ? `G${item.gameNumber} ` : ''}${item.round}: ${item.labelA} vs ${item.labelB}${item.score ? ` (${item.score})` : ''} · ${item.status}`).join('\n');
          if (error.code === 'DOWNSTREAM_STARTED' && !payload.resetDownstream
            && window.confirm(`${error.message}

Reset downstream matches? These results will be cleared:
${lines}`)) {
            payload = { ...payload, resetDownstream: true };
          } else if (error.code === 'CONFIRMATION_REQUIRED' && !payload.confirm
            && window.confirm(`${error.message}

${lines || '• no other unplayed matches'}`)) {
            payload = { ...payload, confirm: true };
          } else {
            throw error;
          }
        }
      }
      const data = result?.data ?? {};
      toast.success(correction ? 'Result correction saved. Standings and bracket recalculated.' : 'Match result recorded');
      if (data.resetMatches?.length) toast.warning(`${data.resetMatches.length} downstream match${data.resetMatches.length === 1 ? ' was' : 'es were'} reset.`);
      if (data.conflicts?.length) toast.warning(`${data.conflicts.length} new schedule conflict${data.conflicts.length === 1 ? '' : 's'} after advancement. Review the schedule.`);
      setEditingMatch('');
      await loadMatches();
    } catch (error) { toast.error(error.message); }
    finally { setBusy(false); }
  }

  return <Page>
    <PageHeader eyebrow="Competition" title="Matches" description="Monitor live play and manage court umpires." />
    <SubTabs tabs={[{ value: 'live', label: 'Live monitoring' }, { value: 'umpires', label: 'Umpires' }]}
      value={tab} onChange={value => { setTab(value); setPage(1); setPlayers([]); }} label="Match sections" />
    {tournaments.length === 0 ? <p className="text-sm text-muted-foreground">No manageable tournaments.</p> : (
      <div className="space-y-4">
        <label className="grid max-w-xl gap-1.5 text-sm font-medium">
          Tournament
          <select className="h-10 min-w-0 rounded-lg border border-border bg-background px-3"
                value={tournamentId} onChange={event => {
                  setTournamentId(event.target.value); setPage(1); setAssignmentPage(1);
                  setSelectedPlayer(null); setEligibility(null); setPlayers([]);
                }}>
            {tournaments.map(tournament => <option key={tournament._id} value={tournament._id}>{tournament.name}</option>)}
          </select>
        </label>

        {tab === 'live' ? <>
          <div className="flex flex-wrap items-end gap-2">
            <label className="grid gap-1 text-sm">Status
              <select className="h-10 min-w-40 rounded-lg border border-border bg-background px-3"
                value={status} onChange={event => { setStatus(event.target.value); setPage(1); }}>
                <option value="">All statuses</option>
                <option value="scheduled">Scheduled</option><option value="live">In progress</option>
                <option value="completed">Completed</option>
              </select>
            </label>
          </div>
          {loading ? <p role="status" className="text-sm text-muted-foreground">Loading matches…</p>
            : matches.length === 0 ? <p className="text-sm text-muted-foreground">No matches in this view.</p>
              : <div className="space-y-3">
                {matches.map(match => <Card key={match.id}>
                  <CardContent className="space-y-3 p-3 sm:p-4">
                    <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0">
                        <p className="break-words font-semibold">{match.round} · {match.matchNumber}</p>
                        <p className="break-words text-sm text-muted-foreground">{match.sides.map(side => side.names.join(' / ') || 'TBD').join(' vs ')}</p>
                        <p className="break-words text-xs text-muted-foreground">{match.sides.map(side => side.team).join(' · ')} · {match.court} · {manilaTime(match.scheduledAt)}</p>
                      </div>
                      <div className="text-sm sm:text-right">
                        <p className="font-medium">{match.status.replaceAll('_', ' ')}{match.corrected ? ' · Corrected' : ''}</p>
                        <p className="text-muted-foreground">{match.umpire ? `Umpire: ${match.umpire}` : 'No active umpire'}</p>
                      </div>
                    </div>
                    {match.score.length > 0 && <p className="text-lg font-semibold tabular-nums">{match.score.map(game => `${game.a}-${game.b}`).join(' · ')}</p>}
                    {match.status !== 'completed' && <div className="flex flex-wrap gap-2">
                      <Button size="sm" variant="outline" onClick={() => setEditingMatch(editingMatch === match.id ? '' : match.id)}>Record result</Button>
                      {match.status === 'live' && <Button size="sm" variant="outline" onClick={() => setEditingMatch(editingMatch === `correct-${match.id}` ? '' : `correct-${match.id}`)}>Correct score</Button>}
                    </div>}
                    {match.status === 'completed' && <Button size="sm" variant="outline"
                      onClick={() => setEditingMatch(editingMatch === `correct-${match.id}` ? '' : `correct-${match.id}`)}>Correct result</Button>}
                    {editingMatch === match.id && <ResultEditor match={match} saving={busy} onCancel={() => setEditingMatch('')}
                      onSave={body => saveResult(match, { ...body, expectedSequence: match.scoreSequence }, false)} />}
                    {editingMatch === `correct-${match.id}` && <ResultEditor match={match} saving={busy} correction onCancel={() => setEditingMatch('')}
                      onSave={body => saveResult(match, { ...body, expectedSequence: match.scoreSequence }, true)} />}
                  </CardContent>
                </Card>)}
              </div>}
          {matchMeta && <Paged page={page} total={matchMeta.total} onChange={value => setPage(value)} />}
        </> : <>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="grid gap-1 text-sm">Court
              <select className="h-10 min-w-0 rounded-lg border border-border bg-background px-3"
                value={courtId} onChange={event => { setCourtId(event.target.value); setAssignmentPage(1); setEligibility(null); }}>
                <option value="">All courts</option>
                {courts.filter(court => court.status === 'active').map(court => <option key={court._id} value={court._id}>{court.name}</option>)}
              </select>
            </label>
            <label className="grid gap-1 text-sm">Manila day
              <Input type="date" value={day} onChange={event => { setDay(event.target.value); setAssignmentPage(1); setEligibility(null); }} />
            </label>
            <label className="grid gap-1 text-sm">Find registered player
              <Input minLength={2} placeholder="Search name or team" value={playerQuery}
                onChange={event => { setPlayerQuery(event.target.value); if (event.target.value.trim().length < 2) setPlayers([]); }} />
            </label>
          </div>
          {issuedCode && <Card className="border-brand-accent/50">
            <CardHeader><CardTitle className="text-base">Code shown once</CardTitle></CardHeader>
            <CardContent><p className="font-mono text-3xl tracking-[0.3em]" aria-label="New umpire code">{issuedCode}</p>
              <p className="mt-2 text-sm text-muted-foreground">Send this code to assigned umpire now. It is not stored in plain text.</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <Button size="sm" onClick={async () => {
                  try {
                    await umpireManagerApi.markCodeSent(tournamentId, issuedAssignmentId);
                    toast.success('Code delivery notification sent');
                  } catch (error) { toast.error(error.message); }
                }}>Mark sent and notify umpire</Button>
                <Button size="sm" variant="outline" onClick={() => { setIssuedCode(''); setIssuedAssignmentId(''); }}>Dismiss code</Button>
              </div>
            </CardContent>
          </Card>}
          {selectedPlayer && <Card>
            <CardHeader><CardTitle className="text-base">{reassignId ? 'Reassign umpire' : 'Assign umpire'}: {selectedPlayer.name}</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              {eligibility?.remainingMatches?.length > 0 && <div className="rounded-lg border border-amber-300 bg-amber-50 p-3">
                <p className="text-sm font-semibold text-amber-900">Unplayed matches</p>
                {eligibility.remainingMatches.map((match, index) => <p key={index} className="break-words text-sm text-amber-900">
                  {match.round} · {match.matchNumber} · {manilaTime(match.scheduledAt)} · {match.status}
                </p>)}
              </div>}
              {eligibility?.hardConflicts?.map((conflict, index) => <p key={index} className="break-words text-sm text-destructive">
                Hard block: {conflict.round} · {conflict.matchNumber} · {manilaTime(conflict.scheduledAt)} · {conflict.status}
              </p>)}
              {eligibility && !eligibility.eligible && !eligibility.hardConflicts?.length
                && !eligibility.remainingMatches?.length && eligibility.lastMatchDay && (
                  <p className="text-sm text-destructive">This player can officiate after {eligibility.lastMatchDay} (Manila).</p>
                )}
              {eligibility?.warnings?.map(warning => <p key={warning} className="text-sm text-amber-700">Warning: {warning}</p>)}
              {eligibility?.requiresEliminationConfirmation && <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" checked={confirmEliminated} onChange={event => setConfirmEliminated(event.target.checked)} />
                <span>Automatic elimination could not confirm that all of this player's entries are out. Confirm manually (fallback, recorded in the audit log).</span>
              </label>}
              <div className="flex flex-wrap gap-2">
                <Button size="sm" disabled={busy || !eligibility?.eligible
                  || (eligibility.requiresEliminationConfirmation && !confirmEliminated)}
                  onClick={() => reassignId
                    ? regenerate(assignments.find(item => String(item.id) === reassignId), true)
                    : assignUmpire()}>
                  {busy ? 'Saving…' : reassignId ? 'Reassign and generate code' : 'Invite and generate code'}
                </Button>
                <Button size="sm" variant="outline" onClick={() => { setSelectedPlayer(null); setReassignId(''); }}>Cancel</Button>
              </div>
            </CardContent>
          </Card>}
          {players.length > 0 && <Card>
            <CardContent className="divide-y divide-border p-0">
              {players.map(player => <button type="button" key={player.id}
                className="flex w-full min-w-0 flex-col items-start gap-1 px-3 py-2 text-left hover:bg-muted/30 sm:flex-row sm:items-center sm:justify-between"
                onClick={() => { setSelectedPlayer(player); setEligibility(null); setConfirmEliminated(false); }}>
                <span className="break-words font-medium">{player.name}</span>
                <span className="break-words text-sm text-muted-foreground">Team: {player.team}</span>
              </button>)}
            </CardContent>
          </Card>}
          {loading ? <p role="status" className="text-sm text-muted-foreground">Loading assignments…</p>
            : assignments.length === 0 ? <p className="text-sm text-muted-foreground">No umpire assignments for this day.</p>
              : <div className="space-y-2">
                {assignments.map(assignment => <Card key={assignment.id}>
                  <CardContent className="flex min-w-0 flex-col gap-3 p-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0">
                      <p className="break-words font-semibold">{assignment.playerName} · {assignment.court} · {assignment.day}</p>
                      <p className="text-sm text-muted-foreground">Status: {assignment.status} · Code expires {manilaTime(assignment.codeExpiresAt)}</p>
                      {assignment.unlockedAt && <p className="text-xs text-brand-accent">Active now</p>}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button size="sm" variant="outline" disabled={busy} onClick={() => regenerate(assignment)}>Regenerate code</Button>
                      <Button size="sm" variant="outline" disabled={busy} onClick={() => {
                        setReassignId(String(assignment.id)); setCourtId(String(assignment.tournamentCourtId));
                        setDay(assignment.day); setSelectedPlayer(null); setPlayerQuery('');
                      }}>Reassign</Button>
                      <Button size="sm" variant="ghost" disabled={busy} onClick={() => revoke(assignment.id)}>Revoke</Button>
                    </div>
                  </CardContent>
                </Card>)}
              </div>}
          {assignmentMeta && <Paged page={assignmentPage} total={assignmentMeta.total} onChange={setAssignmentPage} />}
        </>}
      </div>
    )}
  </Page>;
}
