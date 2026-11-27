import CourtPlanner from './CourtPlanner';
import MatchCard from '../../components/tournament/MatchCard';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import Pager from '../../components/shared/Pager';
import SubTabs, { useTabParam } from '../../components/shared/SubTabs';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/card';
import { FormSelect } from '../../components/ui/FormSelect';
import DatePicker from '../../components/shared/DatePicker';
import { Input } from '../../components/ui/input';
import { Skeleton } from '../../components/ui/skeleton';
import { schedulingApi, apiRequest } from '../../lib/api';
import { clock12, formatArenaTime } from '../../lib/calendar-date';
import { useCurrentTournament } from '../../app/current-tournament';
import { useEditLock } from '../../hooks/use-edit-lock';
import EditLockNotice from '../../components/shared/EditLockNotice';
import { useConfirm } from '../../hooks/use-confirm';

const PAGE_SIZE = 20;
const COURT_PAGE_SIZE = 10;
const TABS = [
  { value: 'generate', label: 'Generate' },
  { value: 'schedule', label: 'Schedule' },
  { value: 'conflicts', label: 'Conflicts' },
  { value: 'courts', label: 'Courts' },
];
const manilaParts = value => Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
}).formatToParts(new Date(value)).filter(part => part.type !== 'literal').map(part => [part.type, part.value]));
function PagerRow({ page, total, onChange, size = PAGE_SIZE }) {
  const pages = Math.max(1, Math.ceil((total ?? 0) / size));
  return <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
    <span>Page {page} of {pages} · {total ?? 0} items</span>
    <Pager page={page - 1} pageCount={pages} label={`Page ${page} of ${pages}`}
      onPrev={() => onChange(Math.max(1, page - 1))} onNext={() => onChange(Math.min(pages, page + 1))} />
  </div>;
}

function CourtForm({ bookingsCourts, revision, onSave, saving }) {
  const [name, setName] = useState('');
  const [courtListingId, setCourtListingId] = useState('');
  const [date, setDate] = useState('');
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('17:00');
  const [windows, setWindows] = useState([]);
  return <Card>
    <CardHeader><CardTitle>Add tournament court</CardTitle></CardHeader>
    <CardContent className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Input aria-label="Court name or number" placeholder="Court 1" value={name} onChange={event => setName(event.target.value)} />
        <FormSelect label="Linked booking court" value={courtListingId} onValueChange={setCourtListingId}
          options={[{ value: '', label: 'No booking-system link' }, ...bookingsCourts.map(court => ({ value: court._id, label: court.name }))]} />
        <DatePicker value={date} placeholder="Availability date (Manila)" onChange={setDate} />
        <div className="grid grid-cols-2 gap-2">
          <Input aria-label="Window starts in Manila" type="time" value={startTime} onChange={event => setStartTime(event.target.value)} />
          <Input aria-label="Window ends in Manila" type="time" value={endTime} onChange={event => setEndTime(event.target.value)} />
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" disabled={!date || endTime <= startTime}
          onClick={() => setWindows(current => [...current, { date, startTime, endTime }])}>Add time window</Button>
        <Button disabled={saving || !name.trim() || !windows.length} onClick={() => onSave({
          name: name.trim(), courtListingId: courtListingId || null, windows, scheduleRevision: revision,
        })}>{saving ? 'Saving…' : 'Save court'}</Button>
      </div>
      <ul className="space-y-1 text-sm text-muted-foreground">
        {windows.map((window, index) => <li key={`${window.date}-${window.startTime}-${index}`} className="flex items-center justify-between gap-2">
          <span>{window.date} · {clock12(window.startTime)}–{clock12(window.endTime)} (Manila)</span>
          <Button size="sm" variant="link" onClick={() => setWindows(current => current.filter((_, item) => item !== index))}>Remove</Button>
        </li>)}
      </ul>
    </CardContent>
  </Card>;
}

export default function SchedulePage() {
  const current = useCurrentTournament();
  const tournamentId = current?.tournament?.id ?? '';
  const [tab, setTab] = useTabParam('scheduleTab', 'generate');
  const [schedule, setSchedule] = useState(null);
  const [conflicts, setConflicts] = useState(null);
  const [bookingCourts, setBookingCourts] = useState([]);
  const [page, setPage] = useState(1);
  const [courtPage, setCourtPage] = useState(1);
  const [busy, setBusy] = useState(false);
  const [requestConfirm, confirmDialog] = useConfirm();
  const [editing, setEditing] = useState('');
  const matchLock = useEditLock('match', editing || null);
  const [selectedMatches, setSelectedMatches] = useState([]);
  const [form, setForm] = useState({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [affectedMatches, setAffectedMatches] = useState([]);

  const load = useCallback(async () => {
    if (!tournamentId) { setLoading(false); return; }
    try {
      const result = await schedulingApi.manager(tournamentId, { page, limit: PAGE_SIZE });
      setSchedule(result?.data ?? null);
      setLoadError('');
    } catch (error) { setLoadError(error.message); }
    finally { setLoading(false); }
  }, [tournamentId, page]);

  useEffect(() => {
    let active = true;
    async function loadCourts() {
      if (!tournamentId) { if (active) setLoading(false); return; }
      setLoading(true);
      try {
        const result = await apiRequest('/courts');
        if (active) setBookingCourts(result?.data ?? []);
      } catch {
        // Courts are optional on this tab.
      }
    }
    void loadCourts();
    return () => { active = false; };
  }, [tournamentId]);

  useEffect(() => {
    const timer = window.setTimeout(load, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  useEffect(() => {
    if (tab !== 'conflicts' || !tournamentId) return undefined;
    let active = true;
    schedulingApi.manager(tournamentId, { page, limit: PAGE_SIZE }).then(result => {
      if (active) setConflicts(result?.data?.conflicts ?? []);
    }).catch(error => setLoadError(error.message));
    return () => { active = false; };
  }, [tab, tournamentId, page]);

  const currentTournament = current?.tournament ?? null;
  // Keep showing the loaded schedule while paging; the skeleton is for the first load only.
  const showSkeleton = loading && !schedule;
  const courtMap = useMemo(() => new Map((schedule?.courts ?? []).map(court => [
    String(court.courtListingId ?? court._id), court,
  ])), [schedule]);
  const categories = schedule?.categories ?? [];
  const matches = schedule?.matches ?? [];
  const conflictsCount = schedule?.meta?.conflictTotal ?? 0;
  const unscheduled = schedule?.meta?.unscheduled ?? [];
  const unscheduledCount = schedule?.meta?.unscheduledCount ?? unscheduled.length ?? 0;

  async function moveEarliest(conflict) {
    if (!schedule || !tournamentId || busy) return;
    setBusy(true);
    try {
      const preview = await schedulingApi.earliestPreview(tournamentId, conflict.matchId);
      const slot = preview?.data ?? preview;
      const when = manilaParts(slot.scheduledAt);
      const label = `Move ${conflict.match ?? 'this match'} to ${slot.courtName} on ${when.year}-${when.month}-${when.day} ${formatArenaTime(slot.scheduledAt)} (Manila)?`;
      if (!await requestConfirm({ title: 'Move this match?', message: label, confirmLabel: 'Move' })) return;
      await schedulingApi.moveEarliest(tournamentId, conflict.matchId, { scheduleRevision: schedule.tournament.scheduleRevision });
      toast.success('Match moved to its earliest valid time');
      await load();
      const refreshed = await schedulingApi.manager(tournamentId, { page: 1, limit: PAGE_SIZE });
      setConflicts(refreshed?.data?.conflicts ?? []);
      setPage(1);
    } catch (error) { toast.error(error.message); }
    finally { setBusy(false); }
  }

  async function act(action, payload) {
    if (!schedule || !tournamentId) return;
    const confirmation = {
      generate: ['Generate schedule?', 'Place the matches into the available court slots.', 'Generate schedule'],
      remaining: ['Schedule remaining matches?', 'Place the unscheduled matches into the available court slots.', 'Schedule matches'],
      publish: ['Publish the schedule?', 'Make the schedule visible to the players.', 'Publish schedule'],
      addCourt: ['Add this court?', 'Add the court and its availability to the tournament.', 'Add court'],
      edit: ['Save this match time?', 'Update the match’s scheduled court and time.', 'Save match'],
      swap: ['Swap these matches?', 'Exchange the scheduled court and time of both selected matches.', 'Swap matches'],
    }[action];
    if (confirmation) {
      const [title, message, confirmLabel] = confirmation;
      if (!await requestConfirm({ title, message, confirmLabel })) return;
    }
    setBusy(true);
    try {
      let response;
      if (action === 'generate' || action === 'remaining') await schedulingApi.generate(tournamentId, { remaining: action === 'remaining', scheduleRevision: schedule.tournament.scheduleRevision });
      else if (action === 'publish') await schedulingApi.publish(tournamentId, { scheduleRevision: schedule.tournament.scheduleRevision });
      else if (action === 'addCourt') await schedulingApi.addCourt(tournamentId, payload);
      else if (action === 'edit') await schedulingApi.edit(tournamentId, payload.matchId, {
        ...payload, scheduleRevision: schedule.tournament.scheduleRevision,
      });
      else if (action === 'swap') await schedulingApi.swap(tournamentId, {
        firstMatchId: selectedMatches[0], secondMatchId: selectedMatches[1],
        scheduleRevision: schedule.tournament.scheduleRevision,
      });
      else if (action === 'cancelCourt') response = await schedulingApi.cancelCourt(tournamentId, payload, {
          scheduleRevision: schedule.tournament.scheduleRevision,
        });
      if (action === 'cancelCourt') setAffectedMatches(response?.data?.affectedMatches ?? []);
      else if (action === 'edit') setAffectedMatches(current => current.filter(match => String(match._id) !== payload.matchId));
      toast.success({
        remaining: 'Remaining matches scheduled', generate: 'Schedule generated', publish: 'Schedule published',
        addCourt: 'Tournament court added', edit: 'Match updated', swap: 'Matches swapped',
        cancelCourt: `${response?.data?.affectedMatches?.length ?? 0} affected matches need reassignment.`,
      }[action]);
      setEditing('');
      setSelectedMatches([]);
      await load();
    } catch (error) { toast.error(error.message); }
    finally { setBusy(false); }
  }

  function startEdit(match) {
    const values = match.scheduledAt ? manilaParts(match.scheduledAt) : {};
    setForm({
      courtId: courtMap.get(String(match.courtId))?._id ?? '',
      date: values.year ? `${values.year}-${values.month}-${values.day}` : '',
      startTime: values.hour ? `${values.hour}:${values.minute}` : '',
      locked: Boolean(match.scheduleLocked),
    });
    setEditing(String(match._id));
  }

  return <Page>
    {confirmDialog}
    <PageHeader title="Schedule" description="Generate, review and publish tournament match times." />
    {!current?.tournament && !current?.loading ? <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
      Choose a current tournament on the Dashboard to manage its schedule.
    </p> : (
      <div className="space-y-4">
        {currentTournament && <SubTabs tabs={TABS.map(item => item.value === 'conflicts'
          ? { ...item, count: conflictsCount } : item)}
        value={TABS.some(item => item.value === tab) ? tab : 'generate'} onChange={next => { setTab(next); setPage(1); }}
        label="Schedule sections" />}
        {loadError && <p className="flex flex-wrap items-center gap-2 text-sm text-destructive" role="alert">
          {loadError}<Button size="sm" variant="outline" onClick={() => { setLoading(true); load(); }}>Retry</Button>
        </p>}
        {showSkeleton ? <Skeleton role="status" aria-label="Loading schedule" className="h-64 w-full" /> : !schedule ? null : (
          <>
            {tab === 'generate' && <Card>
              <CardHeader><CardTitle>Generate schedule</CardTitle></CardHeader>
              <CardContent className="space-y-3">
                <p className="text-sm text-muted-foreground">Only matches from locked category draws are scheduled. Round-robin bracket rounds run before knockout rounds. Bye matches are skipped.</p>
                <CourtPlanner id={tournamentId} version={schedule.tournament.scheduleRevision} summaryOnly />
                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" disabled={busy} onClick={() => act("remaining")}>Schedule remaining</Button>
                  <Button disabled={busy || Boolean(schedule.tournament.schedulePublishedAt) || !categories.some(category => category.drawStatus === 'locked')} onClick={() => act('generate')}>
                    {busy ? 'Working…' : 'Auto-schedule matches'}
                  </Button>
                  <Button variant="outline" disabled={busy || !schedule.meta.total || conflictsCount > 0 || (unscheduledCount ?? 0) > 0 || Boolean(schedule.tournament.schedulePublishedAt)}
                    onClick={() => act('publish')}>{schedule.tournament.schedulePublishedAt ? 'Published' : 'Publish schedule'}</Button>
                </div>
                <p className="text-sm tabular-nums text-muted-foreground">
                  {schedule.tournament.schedulePublishedAt ? 'Players can now view this schedule.' : `${schedule.meta.total} matches · ${conflictsCount} conflict warnings.`}
                </p>
                {(unscheduledCount ?? 0) > 0 && !schedule.tournament.schedulePublishedAt && (
                  <div role="alert" className="space-y-1 rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm">
                    <p className="text-balance font-semibold tabular-nums text-destructive">{unscheduledCount} match{unscheduledCount === 1 ? '' : 'es'} still need{unscheduledCount === 1 ? 's' : ''} a time — publishing is blocked until every match is placed.</p>
                    {unscheduled.length > 0 && <ul className="list-disc space-y-0.5 pl-5 text-destructive">
                      {unscheduled.map(item => <li key={String(item.id)} className="break-words">{item.round} · {item.number} — {item.reason}</li>)}
                    </ul>}
                    <p className="text-muted-foreground">Press “Schedule remaining” to place them. If some still don’t fit, use the fix options in “Schedule fit” above (add a court, extend hours, add a day), then run “Schedule remaining” again.</p>
                  </div>
                )}
                {conflictsCount > 0 && <Button variant="link" className="h-auto p-0" onClick={() => setTab('conflicts')}>Review conflicts before publishing</Button>}
              </CardContent>
            </Card>}

            {tab === 'schedule' && <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm text-muted-foreground">Schedule shown in Asia/Manila time. Locked times stay fixed during regeneration.</p>
                {selectedMatches.length === 2 && <Button variant="outline" disabled={busy} onClick={() => act('swap')}>Swap selected matches</Button>}
              </div>
              {matches.length === 0 ? <p className="text-sm text-muted-foreground">No drawn matches on this page.</p> : (                <div className="space-y-2">
                  {matches.map(match => {
                    const checked = selectedMatches.includes(String(match._id));
                    return <MatchCard key={match._id} match={{ ...match, mySide: null }} category={match.category} selected={checked}>
                      <div className="flex flex-wrap items-center gap-2">
                        {match.status === 'scheduled' && <label className="flex items-center gap-1 text-sm">
                          <input aria-label={`Select ${match.matchNumber} for swap`} type="checkbox" checked={checked}
                            onChange={event => setSelectedMatches(current => event.target.checked
                              ? [...current.slice(-1), String(match._id)]
                              : current.filter(id => id !== String(match._id)))} /> Select for swap
                        </label>}
                        {match.status === 'scheduled' && <Button size="sm" variant="outline" onClick={() => startEdit(match)}>Move / lock</Button>}
                      </div>
                        {editing === String(match._id) && (
                          <form className="grid min-w-0 gap-2 sm:max-w-sm sm:grid-cols-2" noValidate onSubmit={event => {
                            event.preventDefault();
                            if (!form.courtId || !form.date || !form.startTime) { toast.error('Choose a court, date and start time'); return; }
                            act('edit', { matchId: String(match._id), ...form });
                          }}>
                            <div className="sm:col-span-2"><EditLockNotice lock={matchLock} /></div>
                            <select required aria-label="Tournament court" className="h-10 min-w-0 rounded-lg border border-border bg-background px-3 text-sm"
                              value={form.courtId} onChange={event => setForm(value => ({ ...value, courtId: event.target.value }))}>
                              <option value="">Choose court</option>
                              {schedule.courts.filter(item => item.status === 'active').map(item => <option key={item._id} value={item._id}>{item.name}</option>)}
                            </select>
                            <DatePicker label="Match date" required value={form.date} onChange={date => setForm(value => ({ ...value, date }))} />
                            <Input aria-label="Match start time" type="time" required value={form.startTime} onChange={event => setForm(value => ({ ...value, startTime: event.target.value }))} />
                            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.locked}
                              onChange={event => setForm(value => ({ ...value, locked: event.target.checked }))} />Lock time</label>
                            <div className="flex gap-2 sm:col-span-2">
                              <Button type="submit" size="sm" disabled={busy || !form.date || !matchLock.canEdit}>Save</Button>
                              <Button size="sm" type="button" variant="outline" onClick={() => setEditing('')}>Cancel</Button>
                            </div>
                          </form>
                        )}
                    </MatchCard>;
                  })}
                </div>
              )}
              <PagerRow page={page} total={schedule.meta.total} onChange={value => setPage(value)} />
            </>}

            {tab === 'conflicts' && <>
              {unscheduledCount > 0 && <Card className="border-destructive/40">
                <CardHeader><CardTitle>Matches without a time ({unscheduledCount})</CardTitle></CardHeader>
                <CardContent className="space-y-2">
                  <p className="text-sm text-muted-foreground">These are not conflicts — they were never placed on a court. Publishing stays blocked until they all have a time.</p>
                  {unscheduled.length > 0 && <ul className="list-disc space-y-1 pl-5 text-sm">
                    {unscheduled.map(item => <li key={String(item.id)} className="break-words">{item.round} · {item.number} — {item.reason}</li>)}
                  </ul>}
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" disabled={busy} onClick={() => act('remaining')}>Schedule remaining</Button>
                    <Button size="sm" variant="outline" onClick={() => setTab('generate')}>Review fit options</Button>
                  </div>
                </CardContent>
              </Card>}
              {conflictsCount === 0 ? <p className="text-sm text-muted-foreground">No schedule conflicts found.</p> : (
                <div className="space-y-2">
                  {(conflicts ?? []).map((conflict, index) => <Card key={`${String(conflict.matchId)}-${index}`}>
                    <CardContent className="p-3">
                      <p className="break-words text-sm font-medium text-foreground">{conflict.message}</p>
                    </CardContent>
                  </Card>)}
                  <Card><CardContent className="flex min-w-0 flex-col gap-2 p-3">
                    <p className="break-words text-sm font-medium">Move a conflicting match to its earliest valid time</p>
                    <div className="flex flex-wrap gap-2">
                      {[...new Map((conflicts ?? []).map(item => [String(item.matchId), item])).values()].map(item => (
                        <Button key={String(item.matchId)} size="sm" variant="outline" disabled={busy} onClick={() => moveEarliest(item)}>
                          Move {item.match ?? 'match'} to earliest valid time
                        </Button>
                      ))}
                    </div>
                  </CardContent></Card>
                </div>
              )}
              <PagerRow page={page} total={conflictsCount} onChange={value => setPage(value)} />
            </>}

            {tab === 'courts' && <>
              {affectedMatches.length > 0 && <Card>
                <CardHeader><CardTitle>Affected matches to reassign</CardTitle></CardHeader>
                <CardContent className="space-y-2">
                  {affectedMatches.map(match => <p key={match._id} className="break-words text-sm text-muted-foreground">
                    {match.round} · {match.matchNumber}: {match.labelA || 'TBD'} vs {match.labelB || 'TBD'}
                  </p>)}
                  <Button size="sm" variant="outline" onClick={() => setTab('schedule')}>Reassign in Schedule</Button>
                </CardContent>
              </Card>}
              <CourtForm bookingsCourts={bookingCourts} revision={schedule.tournament.scheduleRevision} saving={busy}
                onSave={payload => act('addCourt', payload)} />
              {schedule.courts.length === 0 ? <p className="text-sm text-muted-foreground">No tournament courts configured.</p> : (
                <div className="space-y-2">
                  {schedule.courts.slice((courtPage - 1) * COURT_PAGE_SIZE, courtPage * COURT_PAGE_SIZE).map(court => {
                    const linked = bookingCourts.find(item => String(item._id) === String(court.courtListingId));
                    const affected = matches.filter(match => String(match.courtId) === String(court.courtListingId ?? court._id)).length;
                    const windows = court.windows.map(window => {
                      const start = manilaParts(window.startAt);
                      return `${start.year}-${start.month}-${start.day} ${formatArenaTime(window.startAt)}–${formatArenaTime(window.endAt)}`;
                    });
                    return <Card key={court._id}><CardContent className="flex min-w-0 flex-col gap-2 p-3 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0">
                        <p className="break-words font-medium">{court.name} · {court.status}</p>
                        <p className="break-words text-sm text-muted-foreground">{linked ? `Booking court: ${linked.name}` : 'No booking-system link'} · {affected} matches</p>
                        <p className="break-words text-xs text-muted-foreground">{windows.join(' · ')} (Manila)</p>
                      </div>
                      {court.status === 'active' && <Button size="sm" variant="outline" disabled={busy}
                        onClick={async () => { if (await requestConfirm({ title: `Cancel ${court.name}?`, message: 'Affected matches need reassignment.', confirmLabel: 'Cancel court', tone: 'danger' })) act('cancelCourt', court._id); }}>
                        Cancel court
                      </Button>}
                    </CardContent></Card>;
                  })}
                </div>
              )}
              {schedule.courts.length > COURT_PAGE_SIZE && <PagerRow
                page={courtPage} total={schedule.courts.length}
                size={COURT_PAGE_SIZE} onChange={value => setCourtPage(value)} />}
            </>}
          </>
        )}
      </div>
    )}
  </Page>;
}
