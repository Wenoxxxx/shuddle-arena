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
import { Label } from '../../components/ui/label';
import { Skeleton } from '../../components/ui/skeleton';
import SearchInput from '../../components/shared/SearchInput';
import StatusPill from '../../components/shared/StatusPill';
import { pickleballResultApi, schedulingApi, umpireManagerApi } from '../../lib/api';
import PickleballResultForm from '../../components/tournament/PickleballResultForm';
import { sportOf } from '../../lib/sports';
import { useCurrentTournament } from '../../app/current-tournament';

const PAGE_SIZE = 20;

function Paged({ page, total, onChange }) {
  const count = Math.max(1, Math.ceil((total ?? 0) / PAGE_SIZE));
  return <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
    <span>Page {page} of {count} · {total ?? 0} items</span>
    <Pager page={page - 1} pageCount={count} label={`Page ${page} of ${count}`}
      onPrev={() => onChange(Math.max(1, page - 1))}
      onNext={() => onChange(Math.min(count, page + 1))} />
  </div>;
}

function UmpireCode({ code }) {
  return <span className="text-sm font-normal text-muted-foreground">Code <span className="font-mono font-bold text-foreground">{code}</span></span>;
}

/** Assign one umpire to a match from the day's roster. */
function MatchUmpire({ match, tournamentId, busy, onAssigned }) {
  const [open, setOpen] = useState(false);
  const [roster, setRoster] = useState(null);
  const [choice, setChoice] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmEliminated, setConfirmEliminated] = useState(false);
  const [confirmNeeded, setConfirmNeeded] = useState(false);
  const [requestConfirm, confirmDialog] = useConfirm();
  useEffect(() => {
    if (!open || roster !== null) return undefined;
    let live = true;
    umpireManagerApi.assignments(tournamentId, { limit: 100 })
      .then(result => { if (live) setRoster(result?.data ?? []); })
      .catch(failure => { if (live) setError(failure.message); });
    return () => { live = false; };
  }, [open, tournamentId, roster]);
  const save = async (assignmentId, confirmed = false, resendCode = false) => {
    const options = resendCode
      ? { title: 'Resend the umpire code?', message: 'Send the court code to the assigned umpire’s notifications.', confirmLabel: 'Send code' }
      : assignmentId
        ? { title: 'Assign this umpire?', message: 'Assign the selected umpire to this match and send their court code.', confirmLabel: 'Assign umpire' }
        : { title: 'Clear the umpire assignment?', message: 'Remove the current umpire from this match.', confirmLabel: 'Clear assignment' };
    if (!confirmNeeded && !await requestConfirm(options)) return;
    setSaving(true);
    setError('');
    try {
      await umpireManagerApi.assignMatch(tournamentId, match.id, { assignmentId, confirmEliminated: confirmed, resendCode });
      if (assignmentId) toast.success(resendCode ? 'Code sent to the umpire.' : 'Match umpire assigned and code sent.');
      else toast.success('Match umpire cleared.');
      setOpen(false);
      setConfirmNeeded(false);
      setConfirmEliminated(false);
      await onAssigned().catch(failure => toast.error(failure.message));
    } catch (failure) {
      if (resendCode) toast.error(failure.message);
      else setError(failure.message);
      if (failure.code === 'ELIMINATION_CONFIRMATION_REQUIRED') setConfirmNeeded(true);
    } finally {
      setSaving(false);
    }
  };
  const current = match.umpire;
  const openForm = () => { setChoice(''); setRoster(null); setError(''); setConfirmNeeded(false); setConfirmEliminated(false); setOpen(true); };
  if (!open) {
    return (
      <div className="flex flex-wrap items-center gap-2 text-sm">
        {confirmDialog}
        <span className="text-muted-foreground">Umpire: <span className="font-medium text-foreground">{current ?? 'No umpire assigned'}</span></span>
        {match.umpireCode && <UmpireCode code={match.umpireCode} />}
        {match.umpireCodeAssignmentId && <Button size="sm" variant="outline" disabled={busy || saving}
          onClick={() => save(match.umpireCodeAssignmentId, false, true)}>Send code</Button>}
        {!current && ['scheduled', 'live'].includes(match.status) && <Button size="sm" variant="outline" disabled={busy} onClick={openForm}>Assign</Button>}
        {current && match.status === 'scheduled' && !match.defaultDueAt && <Button size="sm" variant="outline" className="ml-auto" disabled={busy} onClick={openForm}>Replace</Button>}
      </div>
    );
  }
  const options = (roster ?? []).filter(item => ['accepted', 'active'].includes(item.status)
    && (!item.day || !match.scheduledAt || item.day === manilaDateInput(match.scheduledAt)));
  return (
    <div className="space-y-2 rounded-lg border border-border p-3">
      {confirmDialog}
      <p className="text-sm font-semibold">Assign umpire · {match.round} {match.matchNumber}</p>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {confirmNeeded && <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" checked={confirmEliminated} onChange={event => setConfirmEliminated(event.target.checked)} />
        <span>Automatic elimination could not confirm that all of this player's entries are out. Confirm manually (fallback, recorded in the audit log).</span>
      </label>}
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
        <Button size="sm" disabled={saving || !choice || (confirmNeeded && !confirmEliminated)} onClick={() => save(choice, confirmEliminated)}>Assign</Button>
        {match.designatedUmpireAssignmentId && <Button size="sm" variant="outline" disabled={saving} onClick={() => save(null)}>Clear</Button>}
        <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
      </div>
    </div>
  );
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
  // Pickleball has no live scoring: organizers enter each final result here instead of watching live scores.
  const pickleball = sportOf(current?.tournament) === 'pickleball';
  const [resultMatchId, setResultMatchId] = useState('');
  const [resultError, setResultError] = useState('');
  const [requestConfirm, confirmDialog] = useConfirm();
  const [tab, setTab] = useTabParam('matchesTab', 'live');
  const [matches, setMatches] = useState([]);
  const [matchMeta, setMatchMeta] = useState(null);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [playerQuery, setPlayerQuery] = useState('');
  const [players, setPlayers] = useState([]);
  const [selectedPlayer, setSelectedPlayer] = useState(null);
  const [assignError, setAssignError] = useState('');
  const [pool, setPool] = useState([]);
  const [correctingId, setCorrectingId] = useState('');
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

  const loadPool = useCallback(async () => {
    if (!tournamentId) return;
    const result = await umpireManagerApi.assignments(tournamentId, { page: 1, limit: 100 });
    setPool(result?.data ?? []);
  }, [tournamentId]);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      await Promise.all([loadMatches(), loadPool()]);
    } catch (error) { toast.error(error.message); }
    finally { setLoading(false); }
  }, [loadMatches, loadPool]);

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

  async function inviteUmpire() {
    if (!selectedPlayer) return;
    if (!await requestConfirm({ title: 'Invite this umpire?', message: 'Send the selected player an invitation to officiate in this tournament.', confirmLabel: 'Send invitation' })) return;
    setBusy(true);
    setAssignError('');
    try {
      await umpireManagerApi.invite(tournamentId, { playerId: selectedPlayer.id });
      toast.success('Invitation sent. The umpire accepts first, then you can assign them to a match.');
      setSelectedPlayer(null);
      setPlayerQuery('');
      setPlayers([]);
      await loadPool();
    } catch (error) { setAssignError(error.message); toast.error(error.message); }
    finally { setBusy(false); }
  }

  async function sendCode(assignmentId) {
    if (!await requestConfirm({ title: 'Send a new umpire code?', message: 'The new code replaces the current code and appears in the umpire’s notifications.', confirmLabel: 'Send new code' })) return;
    setBusy(true);
    try {
      await umpireManagerApi.regenerate(tournamentId, assignmentId, {});
      await loadPool();
      toast.success('New code sent to the umpire’s notifications.');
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
    if (!await requestConfirm({ title: 'Revoke umpire access?', message: 'The umpire will lose access to this assignment.', confirmLabel: 'Revoke access', tone: 'danger' })) return;
    setBusy(true);
    try {
      await umpireManagerApi.revoke(tournamentId, assignmentId);
      toast.success('Umpire assignment revoked');
      await Promise.all([loadPool(), loadMatches().catch(() => {})]);
    } catch (error) { toast.error(error.message); }
    finally { setBusy(false); }
  }

  async function removeRow(assignmentId) {
    if (!await requestConfirm({ title: 'Remove umpire?', message: 'This permanently removes the invitation record. Matches and scores already recorded are kept.', confirmLabel: 'Remove', tone: 'danger' })) return;
    setBusy(true);
    try {
      await umpireManagerApi.removeAssignment(tournamentId, assignmentId);
      toast.success('Umpire record removed');
      await Promise.all([loadPool(), loadMatches().catch(() => {})]);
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
    <PageHeader title="Matches" description={pickleball ? 'Enter final results and manage court referees.' : 'Monitor live play and assign match umpires.'} />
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
              : 'Assign an umpire on each match card. Scores and results update live.'}</p>
          </div>
          {loading ? <div role="status" aria-label="Loading matches" className="grid min-w-0 gap-4 lg:grid-cols-2"><Skeleton className="h-40 w-full" /><Skeleton className="h-40 w-full" /></div>
            : matches.length === 0 ? <p className="py-8 text-center text-sm text-muted-foreground">No matches in this view.</p>
              : <div className="grid min-w-0 gap-4 lg:grid-cols-2">
                {matches.map(match => {
                  const open = String(resultMatchId) === String(match.id);
                  const canEnter = pickleball && match.sides?.every(side => side.entryId) && ['scheduled', 'completed'].includes(match.status);
                  return <MatchCard key={match.id} match={match} category={match.category} sport={pickleball ? 'pickleball' : 'badminton'} hideUmpire next={getNextMatch(matches, match)}>
                    <div className="space-y-2">
                      {!pickleball && (match.defaultDueAt || match.status !== 'scheduled') && <MatchLiveStatus match={match} />}
                      <MatchUmpire match={match} tournamentId={tournamentId} busy={busy} onAssigned={loadMatches} />
                      <DefaultOverride match={match} busy={busy} onOverride={overrideDefault} />
                      {!pickleball && <PointLog matchId={match.id} />}
                      {!pickleball && match.status === 'completed' && (String(correctingId) === String(match.id)
                        ? <ResultEditor key={match.id} match={match} correction busy={busy}
                          onSave={body => correctMatch(match, body)} onCancel={() => setCorrectingId('')} />
                        : <Button size="sm" variant="outline" disabled={busy} onClick={() => setCorrectingId(String(match.id))}>
                          Correct result
                        </Button>)}
                      {!canEnter ? null : open
                        ? <PickleballResultForm match={match} editing={match.status === 'completed'} busy={busy} error={resultError}
                          onSubmit={values => saveResult(match, values)} onCancel={() => { setResultMatchId(''); setResultError(''); }} />
                        : <Button size="sm" className="min-h-10 w-full" variant={match.status === 'completed' ? 'outline' : 'default'} disabled={busy}
                          onClick={() => { setResultMatchId(String(match.id)); setResultError(''); }}>
                          {match.status === 'completed' ? 'Edit result' : 'Enter result'}
                        </Button>}
                    </div>
                  </MatchCard>;
                })}
              </div>}
          {matchMeta && <Paged page={page} total={matchMeta.total} onChange={value => setPage(value)} />}
        </> : <>
          <div className="grid gap-3 sm:grid-cols-2">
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
                onClick={() => { setSelectedPlayer(player); setAssignError(''); }}>
                <span className="break-words font-medium">{player.name}</span>
                <span className="break-words text-sm text-muted-foreground">Team: {player.team}</span>
              </button>)}
            </CardContent>
          </Card>}
          {pool.length > 0 && <Card>
            <CardHeader><CardTitle>Umpires</CardTitle></CardHeader>
            <CardContent className="divide-y divide-border p-0">
              {pool.filter(row => !row.tournamentCourtId).map(row => <div key={row.id} className="space-y-2 px-3 py-2">
                <div className="flex min-w-0 flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                  <span className="break-words font-medium">{row.playerName}</span>
                  <span className="flex items-center gap-2">
                    <StatusPill tone={row.status === 'active' ? 'success' : 'neutral'} className="capitalize">
                      {row.status === 'active' ? 'Accepted' : 'Pending'}
                    </StatusPill>
                    <Button size="sm" variant="ghost" className="text-destructive" disabled={busy} onClick={() => removeRow(row.id)}>Remove</Button>
                  </span>
                </div>
              </div>)}
              {pool.filter(row => row.tournamentCourtId).map(row => <div key={row.id} className="space-y-2 px-3 py-2">
                <div className="flex min-w-0 flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                  <span className="flex flex-wrap items-baseline gap-x-2">
                    <span className="break-words font-medium">{row.playerName}</span>
                    {row.code && <UmpireCode code={row.code} />}
                  </span>
                  <span className="flex items-center gap-2">
                    <StatusPill tone={row.unlockedAt ? 'success' : 'neutral'} className="capitalize">
                      {row.unlockedAt ? 'Active now' : row.status}
                    </StatusPill>
                    {['invited', 'accepted', 'active'].includes(row.status)
                      ? <span className="flex flex-wrap gap-2">
                        {row.canSendCode && <Button size="sm" variant="outline" disabled={busy} onClick={() => sendCode(row.id)}>Send new code</Button>}
                        <Button size="sm" variant="ghost" className="text-destructive" disabled={busy} onClick={() => revoke(row.id)}>Revoke</Button>
                      </span>
                      : <Button size="sm" variant="ghost" className="text-destructive" disabled={busy} onClick={() => removeRow(row.id)}>Remove</Button>}
                  </span>
                </div>
              </div>)}
            </CardContent>
          </Card>}
          {!loading && pool.length === 0 && <p className="py-8 text-center text-sm text-muted-foreground">No umpires yet. Search above to invite one.</p>}
        </>}
      </div>
    )}
  </Page>;
}
