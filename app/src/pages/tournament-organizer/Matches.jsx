import MatchCard from '../../components/tournament/MatchCard';
import MatchLiveStatus from '../../components/tournament/MatchLiveStatus';
import PointLog from '../../components/tournament/PointLog';
import ResultEditor from '../../components/tournament/ResultEditor';
import { useConfirm } from '../../hooks/use-confirm';
import PromptDialog from '../../components/shared/PromptDialog';
import { manilaDateInput } from '../../lib/manila-time';
import { getNextMatch } from '../../lib/next-match';
import MatchSearch from '../../components/tournament/MatchSearch';
import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import Pager from '../../components/shared/Pager';
import SubTabs, { useTabParam } from '../../components/shared/SubTabs';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/card';
import { FormSelect } from '../../components/ui/FormSelect';
import { Label } from '../../components/ui/label';
import { Skeleton } from '../../components/ui/skeleton';
import { TableCell, TableRow } from '../../components/ui/table';
import DataTable from '../../components/shared/DataTable';
import DatePicker from '../../components/shared/DatePicker';
import SearchInput from '../../components/shared/SearchInput';
import StatusPill from '../../components/shared/StatusPill';
import { schedulingApi, umpireManagerApi } from '../../lib/api';
import { useCurrentTournament } from '../../app/current-tournament';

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

/** Assign one umpire to a match from the day's roster. Clears back to the court umpire. */
function MatchUmpire({ match, tournamentId, busy, onAssigned }) {
  const [open, setOpen] = useState(false);
  const [roster, setRoster] = useState(null);
  const [choice, setChoice] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (!open || roster !== null) return undefined;
    let live = true;
    umpireManagerApi.assignments(tournamentId, { day: manilaDateInput(match.scheduledAt), limit: 100 })
      .then(result => { if (live) setRoster(result?.data ?? []); })
      .catch(failure => { if (live) setError(failure.message); });
    return () => { live = false; };
  }, [open, tournamentId, match.scheduledAt, roster]);
  const save = async assignmentId => {
    setSaving(true);
    setError('');
    try {
      await umpireManagerApi.assignMatch(tournamentId, match.id, { assignmentId });
      toast.success(assignmentId ? 'Match umpire assigned.' : 'Match umpire cleared.');
      setOpen(false);
      onAssigned();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setSaving(false);
    }
  };
  const current = match.designatedUmpire ?? match.umpire ?? null;
  if (!open) {
    return (
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-muted-foreground">Umpire: <span className="font-medium text-foreground">{current ?? 'No umpire assigned'}</span></span>
        {match.status !== 'completed' && <Button size="sm" variant="outline" disabled={busy} onClick={() => { setChoice(''); setRoster(null); setError(''); setOpen(true); }}>Assign</Button>}
      </div>
    );
  }
  const options = (roster ?? []).filter(item => ['invited', 'accepted', 'active'].includes(item.status));
  return (
    <div className="space-y-2 rounded-lg border border-border p-3">
      <p className="text-sm font-semibold">Assign umpire · {match.round} {match.matchNumber}</p>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {roster === null ? <p role="status" className="text-sm text-muted-foreground">Loading umpires…</p>
        : options.length === 0 ? <p className="text-sm text-muted-foreground">No active umpires for this day. Invite one on the Umpires tab first.</p>
        : (
          <label className="grid gap-1 text-sm">Umpire
            <select className="h-10 rounded-lg border border-border bg-background px-3" value={choice}
              onChange={event => setChoice(event.target.value)}>
              <option value="">Choose an umpire…</option>
              {options.map(item => <option key={item.id} value={String(item.id)}>{item.playerName} · {item.court} · {item.status}</option>)}
            </select>
          </label>
        )}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" disabled={saving || !choice} onClick={() => save(choice)}>Assign</Button>
        {match.designatedUmpireAssignmentId && <Button size="sm" variant="outline" disabled={saving} onClick={() => save(null)}>Clear</Button>}
        <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
      </div>
    </div>
  );
}

/** Why an umpire cannot take this court and day, if anything blocks it. */
function EligibilityNotes({ eligibility }) {
  if (!eligibility) return null;
  return <>
    {eligibility.remainingMatches?.length > 0 && <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3">
      <p className="text-sm font-semibold text-foreground">Unplayed matches</p>
      {eligibility.remainingMatches.map((match, index) => <p key={index} className="break-words text-sm text-foreground">
        {match.round} · {match.matchNumber} · {manilaTime(match.scheduledAt)} · {match.status}
      </p>)}
    </div>}
    {eligibility.hardConflicts?.map((conflict, index) => <p key={index} className="break-words text-sm text-destructive">
      Hard block: {conflict.round} · {conflict.matchNumber} · {manilaTime(conflict.scheduledAt)} · {conflict.status}
    </p>)}
    {eligibility && !eligibility.eligible && !eligibility.hardConflicts?.length
      && !eligibility.remainingMatches?.length && eligibility.lastMatchDay && (
        <p className="text-sm text-destructive">This player can officiate after {eligibility.lastMatchDay} (Manila).</p>
      )}
    {eligibility && !eligibility.eligible && !eligibility.hardConflicts?.length
      && !eligibility.remainingMatches?.length && !eligibility.lastMatchDay && (
        <p className="text-sm text-destructive">This player cannot be assigned for this court and day.</p>
      )}
    {eligibility.warnings?.map(warning => <p key={warning} className="text-sm text-amber-700">Warning: {warning}</p>)}
  </>;
}

/** Let a partially absent doubles pair play on despite the running default timer. */
function DefaultOverride({ match, busy, onOverride }) {
  const [open, setOpen] = useState(false);
  if (!match.defaultDueAt || match.defaultOverrideBy) return null;
  const idx = match.defaultAbsentSide === 'A' ? 0 : match.defaultAbsentSide === 'B' ? 1 : -1;
  const sidePlayers = idx >= 0 ? match.sides?.[idx]?.players ?? [] : [];
  const absentCount = (match.defaultAbsentPlayerIds ?? []).length;
  const partial = sidePlayers.length > 1 && absentCount > 0 && absentCount < sidePlayers.length;
  if (!partial) return null;
  return (
    <>
      {open && (
        <PromptDialog
          title="Let the pair play?"
          message="Only part of the doubles side is missing. Overriding clears the default timer and the match proceeds."
          fieldLabel="Note"
          placeholder="Optional"
          confirmLabel="Allow play"
          busy={busy}
          onClose={() => setOpen(false)}
          onConfirm={note => onOverride(match, note)}
        />
      )}
      <Button size="sm" variant="outline" disabled={busy} onClick={() => setOpen(true)}>Allow play</Button>
    </>
  );
}

export default function MatchesPage() {
  const current = useCurrentTournament();
  const tournamentId = current?.tournament?.id ?? '';
  const [tab, setTab] = useTabParam('matchesTab', 'live');
  const [matches, setMatches] = useState([]);
  const [matchMeta, setMatchMeta] = useState(null);
  const [assignments, setAssignments] = useState([]);
  const [assignmentMeta, setAssignmentMeta] = useState(null);
  const [courts, setCourts] = useState([]);
  const [day, setDay] = useState(manilaToday());
  const [courtId, setCourtId] = useState('');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [assignmentPage, setAssignmentPage] = useState(1);
  const [playerQuery, setPlayerQuery] = useState('');
  const [players, setPlayers] = useState([]);
  const [selectedPlayer, setSelectedPlayer] = useState(null);
  const [eligibility, setEligibility] = useState(null);
  const [confirmEliminated, setConfirmEliminated] = useState(false);
  const [assignError, setAssignError] = useState('');
  const [pool, setPool] = useState([]);
  const [assigningId, setAssigningId] = useState('');
  const [assignMatchId, setAssignMatchId] = useState('');
  const [assignMatches, setAssignMatches] = useState([]);
  const [assignLoading, setAssignLoading] = useState(false);
  const [correctingId, setCorrectingId] = useState('');
  const [requestConfirm, confirmDialog] = useConfirm();
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);

  const loadMatches = useCallback(async () => {
    if (!tournamentId) return;
    const result = await umpireManagerApi.matches({
      tournamentId, page, limit: PAGE_SIZE, ...(query ? { q: query } : {}), ...(status ? { status } : {}),
    });
    setMatches(result?.data ?? []);
    setMatchMeta(result?.meta ?? null);
  }, [tournamentId, page, status, query]);

  useEffect(() => {
    if (tab !== 'live' || !tournamentId) return;
    const timer = window.setInterval(() => { if (!document.hidden) loadMatches().catch(() => {}); }, 4000);
    return () => window.clearInterval(timer);
  }, [tab, tournamentId, loadMatches]);

  const loadAssignments = useCallback(async () => {
    if (!tournamentId) return;
    const result = await umpireManagerApi.assignments(tournamentId, {
      page: assignmentPage, limit: PAGE_SIZE, day, ...(courtId ? { courtId } : {}),
    });
    setAssignments(result?.data ?? []);
    setAssignmentMeta(result?.meta ?? null);
  }, [tournamentId, assignmentPage, day, courtId]);

  const loadPool = useCallback(async () => {
    if (!tournamentId) return;
    const result = await umpireManagerApi.assignments(tournamentId, { page: 1, limit: 100 });
    setPool((result?.data ?? []).filter(item => !item.tournamentCourtId));
  }, [tournamentId]);

  const loadCourts = useCallback(async () => {
    if (!tournamentId) return;
    const result = await schedulingApi.manager(tournamentId, { page: 1, limit: 1 });
    setCourts(result?.data?.courts ?? []);
  }, [tournamentId]);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      await Promise.all([loadMatches(), loadAssignments(), loadCourts(), loadPool()]);
    } catch (error) { toast.error(error.message); }
    finally { setLoading(false); }
  }, [loadMatches, loadAssignments, loadCourts, loadPool]);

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
    const row = pool.find(item => String(item.id) === String(assigningId));
    const picked = assignMatches.find(item => String(item.id) === String(assignMatchId));
    const court = picked ? courts.find(item => item.status === 'active' && item.name === picked.court) : null;
    if (!row || !tournamentId || !picked || !court) return undefined;
    let active = true;
    umpireManagerApi.eligibility(tournamentId, { playerId: row.playerId, courtId: String(court._id), day: manilaDateInput(picked.scheduledAt) })
      .then(result => { if (active) setEligibility(result?.data ?? null); })
      .catch(error => {
        if (active) {
          setEligibility(error.details ?? null);
          toast.error(error.message);
        }
      });
    return () => { active = false; };
  }, [pool, assigningId, assignMatches, courts, tournamentId, assignMatchId]);

  async function inviteUmpire() {
    if (!selectedPlayer) return;
    setBusy(true);
    setAssignError('');
    try {
      await umpireManagerApi.invite(tournamentId, { playerId: selectedPlayer.id });
      toast.success('Invitation sent. The umpire accepts first, then you assign their court.');
      setSelectedPlayer(null);
      setPlayerQuery('');
      setPlayers([]);
      await loadPool();
    } catch (error) { setAssignError(error.message); toast.error(error.message); }
    finally { setBusy(false); }
  }

  const loadAssignMatches = useCallback(async () => {
    if (!tournamentId) return [];
    setAssignLoading(true);
    try {
      const [scheduled, live] = await Promise.all([
        umpireManagerApi.matches({ tournamentId, status: 'scheduled', page: 1, limit: 100 }),
        umpireManagerApi.matches({ tournamentId, status: 'live', page: 1, limit: 100 }),
      ]);
      const rows = [...(scheduled?.data ?? []), ...(live?.data ?? [])];
      setAssignMatches(rows);
      return rows;
    } catch (failure) { toast.error(failure.message); return []; }
    finally { setAssignLoading(false); }
  }, [tournamentId]);

  async function assignToMatch() {
    if (!assigningId) return;
    if (!assignMatchId) { setAssignError('Choose a match first.'); return; }
    setBusy(true);
    setAssignError('');
    try {
      await umpireManagerApi.assignUmpireMatch(tournamentId, assigningId, { matchId: assignMatchId, confirmEliminated });
      toast.success('Match assigned. The code was sent straight to the umpire.');
      setAssigningId('');
      setAssignMatchId('');
      setAssignMatches([]);
      setEligibility(null);
      setConfirmEliminated(false);
      await Promise.all([loadPool(), loadAssignments(), loadMatches().catch(() => {})]);
    } catch (error) { setAssignError(error.message); toast.error(error.message); }
    finally { setBusy(false); }
  }

  async function regenerate(assignment) {
    setBusy(true);
    try {
      await umpireManagerApi.regenerate(tournamentId, assignment.id, {});
      toast.success('New code sent straight to the umpire.');
      await loadAssignments();
    } catch (error) { toast.error(error.message); }
    finally { setBusy(false); }
  }

  async function revoke(assignmentId) {
    setBusy(true);
    try {
      await umpireManagerApi.revoke(tournamentId, assignmentId);
      toast.success('Umpire assignment revoked');
      await Promise.all([loadAssignments(), loadPool().catch(() => {})]);
    } catch (error) { toast.error(error.message); }
    finally { setBusy(false); }
  }

  async function removeRow(assignmentId) {
    if (!await requestConfirm({ title: 'Remove umpire?', message: 'This permanently removes the invitation record. Matches and scores already recorded are kept.', confirmLabel: 'Remove', tone: 'danger' })) return;
    setBusy(true);
    try {
      await umpireManagerApi.removeAssignment(tournamentId, assignmentId);
      toast.success('Umpire record removed');
      await Promise.all([loadAssignments(), loadPool().catch(() => {})]);
    } catch (error) { toast.error(error.message); }
    finally { setBusy(false); }
  }

  async function overrideDefault(match, note) {
    setBusy(true);
    try {
      await umpireManagerApi.overrideDefault(tournamentId, match.id, note ? { note } : {});
      toast.success('Default overridden. The match can proceed.');
      loadMatches().catch(() => {});
    } catch (failure) {
      toast.error(failure.message);
    } finally {
      setBusy(false);
    }
  }

  async function correctMatch(match, body) {
    setBusy(true);
    try {
      let payload = { expectedSequence: match.scoreSequence ?? 0, ...body };
      for (;;) {
        try {
          await umpireManagerApi.correctMatch(tournamentId, match.id, payload);
          break;
        } catch (failure) {
          const lines = (failure.details?.matches ?? []).map(item => `• ${item.round}: ${item.labelA ?? ''} vs ${item.labelB ?? ''} · ${item.status}`).join('\n');
          if (failure.code === 'DOWNSTREAM_STARTED' && !payload.resetDownstream
            && await requestConfirm({ title: 'Reset later matches?', message: `${failure.message}\n\n${lines}`, confirmLabel: 'Reset and save', tone: 'danger' })) {
            payload = { ...payload, resetDownstream: true };
          } else if (failure.code === 'CONFIRMATION_REQUIRED' && !payload.confirm
            && await requestConfirm({ title: 'Save anyway?', message: `${failure.message}\n\n${lines || '• no other unplayed matches'}`, confirmLabel: 'Save anyway' })) {
            payload = { ...payload, confirm: true };
          } else throw failure;
        }
      }
      toast.success('Correction saved. Standings and bracket recalculated.');
      setCorrectingId('');
      loadMatches().catch(() => {});
    } catch (failure) {
      toast.error(failure.message);
    } finally {
      setBusy(false);
    }
  }

  return <Page>
    {confirmDialog}
    <PageHeader title="Matches" description="Monitor live play and manage court umpires." />
    <SubTabs tabs={[{ value: 'live', label: 'Live monitoring' }, { value: 'umpires', label: 'Umpires' }]}
      value={tab} onChange={value => { setTab(value); setPage(1); setPlayers([]); }} label="Match sections" />
    {!current?.tournament && !current?.loading ? <p className="text-sm text-muted-foreground">Choose a current tournament on the Dashboard to monitor its matches.</p> : (
      <div className="space-y-4">
        {tab === 'live' ? <>
          <MatchSearch value={query} onSearch={term => { setPage(1); setQuery(term); }} />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div role="group" aria-label="Match status" className="flex flex-wrap gap-1.5">
              {[['', 'All'], ['live', 'Live'], ['scheduled', 'Pending'], ['completed', 'Finished']].map(([value, label]) =>
                <Button key={value} size="sm" variant={status === value ? 'default' : 'outline'} aria-pressed={status === value}
                  onClick={() => { setStatus(value); setPage(1); }}>{label}</Button>)}
            </div>
            <p className="text-xs text-muted-foreground">Scores and results are recorded by each court's assigned umpire. Updates arrive live.</p>
          </div>
          {loading ? <div role="status" aria-label="Loading matches" className="grid min-w-0 gap-4 lg:grid-cols-2"><Skeleton className="h-40 w-full" /><Skeleton className="h-40 w-full" /></div>
            : matches.length === 0 ? <p className="py-8 text-center text-sm text-muted-foreground">No matches in this view.</p>
              : <div className="grid min-w-0 gap-4 lg:grid-cols-2">
                {matches.map(match => <MatchCard key={match.id} match={match} category={match.category} next={getNextMatch(matches, match)}>
                  <div className="space-y-2">
                    {(match.defaultDueAt || match.status !== 'scheduled') && <MatchLiveStatus match={match} />}
                    <MatchUmpire match={match} tournamentId={tournamentId} busy={busy} onAssigned={() => loadMatches().catch(() => {})} />
                    <DefaultOverride match={match} busy={busy} onOverride={overrideDefault} />
                    <PointLog matchId={match.id} />
                    {match.status === 'completed' && (String(correctingId) === String(match.id)
                      ? <ResultEditor key={match.id} match={match} correction busy={busy}
                        onSave={body => correctMatch(match, body)} onCancel={() => setCorrectingId('')} />
                      : <Button size="sm" variant="outline" disabled={busy} onClick={() => setCorrectingId(String(match.id))}>
                        Correct result
                      </Button>)}
                  </div>
                </MatchCard>)}
              </div>}
          {matchMeta && <Paged page={page} total={matchMeta.total} onChange={value => setPage(value)} />}
        </> : <>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="grid gap-2"><Label>Court</Label>
              <FormSelect label="Court" value={courtId} onValueChange={value => { setCourtId(value); setAssignmentPage(1); setEligibility(null); }}
                options={[{ value: '', label: 'All courts' }, ...courts.filter(court => court.status === 'active').map(court => ({ value: String(court._id), label: court.name }))]} />
            </div>
            <div className="grid gap-2"><Label htmlFor="umpire-day">Manila day</Label>
              {/* Assignments are always for one day, so Clear falls back to today instead of an empty filter. */}
              <DatePicker id="umpire-day" value={day} onChange={value => { setDay(value || manilaToday()); setAssignmentPage(1); setEligibility(null); }} />
            </div>
            <div className="grid gap-2"><Label>Find registered player</Label>
              <SearchInput label="Find registered player" type="search" minLength={2} placeholder="Search name or team" value={playerQuery} className="sm:w-full"
                onChange={event => { setPlayerQuery(event.target.value); if (event.target.value.trim().length < 2) setPlayers([]); }} />
            </div>
          </div>

          {selectedPlayer && <Card>
            <CardHeader><CardTitle>Invite umpire: {selectedPlayer.name}</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              <p className="text-sm text-muted-foreground">They accept first. You assign their court next, and the code goes straight to them.</p>
              {assignError && <p role="alert" className="text-sm text-destructive">{assignError}</p>}
              <div className="flex flex-wrap gap-2">
                <Button size="sm" disabled={busy} onClick={inviteUmpire}>
                  {busy ? 'Saving…' : 'Send invite'}
                </Button>
                <Button size="sm" variant="outline" onClick={() => { setSelectedPlayer(null); setAssignError(''); }}>Cancel</Button>
              </div>
            </CardContent>
          </Card>}
          {players.length > 0 && <Card>
            <CardContent className="divide-y divide-border p-0">
              {players.map(player => <button type="button" key={player.id}
                className="flex w-full min-w-0 flex-col items-start gap-1 px-3 py-2 text-left hover:bg-muted/30 sm:flex-row sm:items-center sm:justify-between"
                onClick={() => { setSelectedPlayer(player); setEligibility(null); setConfirmEliminated(false); setAssignError(''); }}>
                <span className="break-words font-medium">{player.name}</span>
                <span className="break-words text-sm text-muted-foreground">Team: {player.team}</span>
              </button>)}
            </CardContent>
          </Card>}
          {pool.length > 0 && <Card>
            <CardHeader><CardTitle>Invited umpires</CardTitle></CardHeader>
            <CardContent className="divide-y divide-border p-0">
              {pool.map(row => <div key={row.id} className="space-y-2 px-3 py-2">
                <div className="flex min-w-0 flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                  <span className="break-words font-medium">{row.playerName}</span>
                  <span className="flex items-center gap-2">
                    <StatusPill tone={row.status === 'active' ? 'success' : 'neutral'} className="capitalize">
                      {row.status === 'active' ? 'Accepted' : 'Pending'}
                    </StatusPill>
                    {row.status === 'active' && <Button size="sm" variant="outline" disabled={busy}
                      onClick={() => { setAssigningId(String(row.id)); setAssignMatchId(''); setEligibility(null); setConfirmEliminated(false); setAssignError(''); loadAssignMatches(); }}>
                      {String(assigningId) === String(row.id) ? 'Assigning…' : 'Assign match'}
                    </Button>}
                    <Button size="sm" variant="ghost" className="text-destructive" disabled={busy} onClick={() => removeRow(row.id)}>Remove</Button>
                  </span>
                </div>
                {String(assigningId) === String(row.id) && (
                  <div className="grid gap-2">
                    <label className="grid gap-1 text-sm">Match (court and day come from the match)
                      <select className="h-10 rounded-lg border border-border bg-background px-3" value={assignMatchId}
                        onChange={event => { setAssignMatchId(event.target.value); setEligibility(null); }}>
                        <option value="">Choose match…</option>
                        {assignMatches.map(item => <option key={String(item.id)} value={String(item.id)}>
                          {item.round} {item.matchNumber} — {item.court} — {item.scheduledAt ? manilaDateInput(item.scheduledAt) : 'unscheduled'} — {item.status}
                        </option>)}
                      </select>
                    </label>
                    {assignLoading && <p role="status" className="text-sm text-muted-foreground">Loading matches…</p>}
                    <div className="flex flex-wrap gap-2">
                      <Button size="sm" disabled={busy || !assignMatchId || (eligibility && !eligibility.eligible)
                        || (eligibility?.requiresEliminationConfirmation && !confirmEliminated)} onClick={assignToMatch}>
                        {busy ? 'Saving…' : 'Assign'}
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => { setAssigningId(''); setAssignMatchId(''); setEligibility(null); setAssignError(''); }}>Cancel</Button>
                    </div>
                  </div>
                )}
                {String(assigningId) === String(row.id) && <>
                  <EligibilityNotes eligibility={eligibility} />
                  {eligibility?.requiresEliminationConfirmation && <label className="flex items-start gap-2 text-sm">
                    <input type="checkbox" checked={confirmEliminated} onChange={event => setConfirmEliminated(event.target.checked)} />
                    <span>Automatic elimination could not confirm that all of this player's entries are out. Confirm manually (fallback, recorded in the audit log).</span>
                  </label>}
                  {assignError && <p role="alert" className="text-sm text-destructive">{assignError}</p>}
                </>}
              </div>)}
            </CardContent>
          </Card>}
          <DataTable headers={['Umpire', 'Court', 'Day', 'Status', 'Code expires', { label: 'Actions', align: 'right' }]} minWidth={820}>
            {loading ? Array.from({ length: 3 }, (_, index) => <TableRow key={index} aria-hidden="true" className="hover:bg-transparent">
              {Array.from({ length: 6 }, (_, cell) => <TableCell key={cell} className="px-3"><Skeleton className="h-4 w-20" /></TableCell>)}
            </TableRow>) : assignments.map(assignment => <TableRow key={assignment.id} className="hover:bg-brand-accent/5">
              <TableCell className="px-3 whitespace-normal text-sm font-semibold text-card-foreground">{assignment.playerName}</TableCell>
              <TableCell className="px-3 text-sm">{assignment.court}</TableCell>
              <TableCell className="px-3 text-sm tabular-nums text-muted-foreground">{assignment.day}</TableCell>
              <TableCell className="px-3"><StatusPill tone={assignment.unlockedAt ? 'success' : 'neutral'} className="capitalize">{assignment.unlockedAt ? 'Active now' : assignment.status}</StatusPill></TableCell>
              <TableCell className="px-3 text-sm tabular-nums text-muted-foreground">{manilaTime(assignment.codeExpiresAt)}</TableCell>
              <TableCell className="px-3 text-right">
                {['invited', 'accepted', 'active'].includes(assignment.status) ? (
                  <div className="flex justify-end gap-2">
                    <Button size="sm" variant="outline" disabled={busy} onClick={() => regenerate(assignment)}>Regenerate code</Button>
                    <Button size="sm" variant="ghost" className="text-destructive" disabled={busy} onClick={() => revoke(assignment.id)}>Revoke</Button>
                  </div>
                ) : <Button size="sm" variant="ghost" className="text-destructive" disabled={busy} onClick={() => removeRow(assignment.id)}>Remove</Button>}
              </TableCell>
            </TableRow>)}
          </DataTable>
          {!loading && assignments.length === 0 && <p className="py-8 text-center text-sm text-muted-foreground">No umpire assignments for this day.</p>}
          {assignmentMeta && <Paged page={assignmentPage} total={assignmentMeta.total} onChange={setAssignmentPage} />}
        </>}
      </div>
    )}
  </Page>;
}
