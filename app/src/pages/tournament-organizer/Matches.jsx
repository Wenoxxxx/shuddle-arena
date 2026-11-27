import MatchCard from '../../components/tournament/MatchCard';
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
import { pickleballResultApi, schedulingApi, umpireManagerApi } from '../../lib/api';
import PickleballResultForm from '../../components/tournament/PickleballResultForm';
import { useConfirm } from '../../hooks/use-confirm';
import { sportOf } from '../../lib/sports';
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

export default function MatchesPage() {
  const current = useCurrentTournament();
  const tournamentId = current?.tournament?.id ?? '';
  // Pickleball has no live scoring: organizers enter each final result here instead of watching live scores.
  const pickleball = sportOf(current?.tournament) === 'pickleball';
  const [resultMatchId, setResultMatchId] = useState('');
  const [resultError, setResultError] = useState('');
  const [requestConfirm, confirmDialog] = useConfirm();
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
  const [reassignId, setReassignId] = useState('');
  const [issuedCode, setIssuedCode] = useState('');
  const [issuedAssignmentId, setIssuedAssignmentId] = useState('');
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
    if (tab !== 'live' || !tournamentId || pickleball) return;
    const timer = window.setInterval(() => { if (!document.hidden) loadMatches().catch(() => {}); }, 4000);
    return () => window.clearInterval(timer);
  }, [tab, tournamentId, loadMatches, pickleball]);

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

  async function saveResult(match, values) {
    const editing = match.status === 'completed';
    setBusy(true);
    setResultError('');
    try {
      let body = { ...values, expectedSequence: match.scoreSequence ?? 0 };
      for (;;) {
        try {
          await (editing ? pickleballResultApi.edit : pickleballResultApi.record)(tournamentId, match.id, body);
          break;
        } catch (error) {
          const later = (error.details?.matches ?? []).map(item => `• ${item.round}: ${item.labelA} vs ${item.labelB}`).join('\n');
          if (error.code === 'DOWNSTREAM_STARTED' && !body.resetDownstream
            && await requestConfirm({ title: 'Reset later matches?', message: `${error.message}\n\n${later}`, confirmLabel: 'Reset and save', tone: 'danger' })) {
            body = { ...body, resetDownstream: true };
          } else throw error;
        }
      }
      toast.success(editing ? 'Result updated. Standings and bracket recalculated.' : 'Result saved. Standings and bracket updated.');
      setResultMatchId('');
      await loadMatches();
    } catch (error) {
      setResultError(error.message);
      if (['OUT_OF_ORDER', 'RESULT_EXISTS'].includes(error.code)) await loadMatches();
    } finally { setBusy(false); }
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

  return <Page>
    {confirmDialog}
    <PageHeader title="Matches" description={pickleball ? 'Enter final results and manage court referees.' : 'Monitor live play and manage court umpires.'} />
    <SubTabs tabs={[{ value: 'live', label: pickleball ? 'Results' : 'Live monitoring' }, { value: 'umpires', label: 'Umpires' }]}
      value={tab} onChange={value => { setTab(value); setPage(1); setPlayers([]); }} label="Match sections" />
    {!current?.tournament && !current?.loading ? <p className="text-sm text-muted-foreground">Choose a current tournament on the Dashboard to monitor its matches.</p> : (
      <div className="space-y-4">
        {tab === 'live' ? <>
          <MatchSearch value={query} onSearch={term => { setPage(1); setQuery(term); }} />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div role="group" aria-label="Match status" className="flex flex-wrap gap-1.5">
              {(pickleball ? [['', 'All'], ['scheduled', 'Upcoming'], ['completed', 'Completed']]
                : [['', 'All'], ['live', 'Live'], ['scheduled', 'Pending'], ['completed', 'Finished']]).map(([value, label]) =>
                <Button key={value} size="sm" variant={status === value ? 'default' : 'outline'} aria-pressed={status === value}
                  onClick={() => { setStatus(value); setPage(1); }}>{label}</Button>)}
            </div>
            <p className="text-xs text-muted-foreground">{pickleball
              ? 'Enter each result once the match ends, or let the court referee record it.'
              : "Scores and results are recorded by each court's assigned umpire. Updates every few seconds."}</p>
          </div>
          {loading ? <div role="status" aria-label="Loading matches" className="grid min-w-0 gap-4 lg:grid-cols-2"><Skeleton className="h-40 w-full" /><Skeleton className="h-40 w-full" /></div>
            : matches.length === 0 ? <p className="py-8 text-center text-sm text-muted-foreground">No matches in this view.</p>
              : <div className="grid min-w-0 gap-4 lg:grid-cols-2">
                {matches.map(match => {
                  const open = String(resultMatchId) === String(match.id);
                  const canEnter = pickleball && match.sides?.every(side => side.entryId) && ['scheduled', 'completed'].includes(match.status);
                  return <MatchCard key={match.id} match={match} category={match.category} sport={pickleball ? 'pickleball' : 'badminton'} next={getNextMatch(matches, match)}>
                    {!canEnter ? null : open
                      ? <PickleballResultForm match={match} editing={match.status === 'completed'} busy={busy} error={resultError}
                        onSubmit={values => saveResult(match, values)} onCancel={() => { setResultMatchId(''); setResultError(''); }} />
                      : <Button size="sm" className="min-h-10 w-full" variant={match.status === 'completed' ? 'outline' : 'default'} disabled={busy}
                        onClick={() => { setResultMatchId(String(match.id)); setResultError(''); }}>
                        {match.status === 'completed' ? 'Edit result' : 'Enter result'}
                      </Button>}
                  </MatchCard>;
                })}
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
          {issuedCode && <Card className="border-brand-accent/50">
            <CardHeader><CardTitle>Code shown once</CardTitle></CardHeader>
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
            <CardHeader><CardTitle>{reassignId ? 'Reassign umpire' : 'Assign umpire'}: {selectedPlayer.name}</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              {eligibility?.remainingMatches?.length > 0 && <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3">
                <p className="text-sm font-semibold text-foreground">Unplayed matches</p>
                {eligibility.remainingMatches.map((match, index) => <p key={index} className="break-words text-sm text-foreground">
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
                <div className="flex justify-end gap-2">
                  <Button size="sm" variant="outline" disabled={busy} onClick={() => regenerate(assignment)}>Regenerate code</Button>
                  <Button size="sm" variant="outline" disabled={busy} onClick={() => {
                    setReassignId(String(assignment.id)); setCourtId(String(assignment.tournamentCourtId));
                    setDay(assignment.day); setSelectedPlayer(null); setPlayerQuery('');
                  }}>Reassign</Button>
                  <Button size="sm" variant="ghost" className="text-destructive" disabled={busy} onClick={() => revoke(assignment.id)}>Revoke</Button>
                </div>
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
