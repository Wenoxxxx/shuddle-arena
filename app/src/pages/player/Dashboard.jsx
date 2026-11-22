import { playerName } from '../../../../shared/player-name.mjs';
import { ArrowUpRight, CalendarDays, ClipboardList, Clock, Swords, Trophy } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/card';
import StatCard from '../../components/dashboard/StatCard';
import DashboardDonut from '../../components/dashboard/DashboardDonut';
import DashboardBars from '../../components/dashboard/DashboardBars';
import PlayerMatchRecord from '../../components/dashboard/PlayerMatchRecord';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import { useAuth } from '../../app/auth';
import { entryApi, historyApi, schedulingApi } from '../../lib/api';

const ENTRY_BUCKETS = [
  { statuses: ['active'], label: 'Active', tone: 'green' },
  { statuses: ['approved'], label: 'Approved', tone: 'blue' },
  { statuses: ['payment_submitted'], label: 'Payment submitted', tone: 'amber' },
  { statuses: ['under_review', 'submitted'], label: 'In review', tone: 'purple' },
  { statuses: ['pending_partner', 'pending_invitee'], label: 'Waiting on partner', tone: 'amber' },
  { statuses: ['pending', 'confirmed'], label: 'Pending', tone: 'gray' },
  { statuses: ['waitlisted'], label: 'Waitlisted', tone: 'gray' },
];

const manila = value => value ? new Intl.DateTimeFormat('en-PH', { timeZone: 'Asia/Manila', weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(value)) : '';
const ACTION_STATUSES = new Set(['pending_partner', 'approved']);

function useCountdown(target) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!target) return;
    const id = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(id);
  }, [target]);
  if (!target) return null;
  const diff = new Date(target).getTime() - now;
  if (diff <= 0) return 'Starting now';
  const hours = Math.floor(diff / 3_600_000);
  const mins = Math.floor((diff % 3_600_000) / 60_000);
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${mins}m`;
}

/** Player home: next tournament match, entries that need action, and the player's real record. */
export default function Dashboard() {
  const { currentUser } = useAuth();
  const [state, setState] = useState({ loading: true, error: '', next: null, entries: [], summary: null, recordEntries: [] });

  useEffect(() => {
    let active = true;
    Promise.all([
      schedulingApi.mine({ page: 1, limit: 1, section: 'upcoming' }),
      entryApi.mine({ limit: 50 }),
      historyApi.myRecord({ page: 1, limit: 5 }),
    ]).then(([matches, entries, record]) => {
      if (!active) return;
      setState({
        loading: false, error: '', next: matches?.data?.nextMatch ?? null,
        entries: entries?.data ?? [], summary: record?.summary ?? null, recordEntries: record?.data ?? [],
      });
    }).catch(failure => { if (active) setState(current => ({ ...current, loading: false, error: failure.message })); });
    return () => { active = false; };
  }, []);

  const needsAction = state.entries.filter(entry => ACTION_STATUSES.has(entry.status) && (entry.canPay || entry.canRespond));
  const activeEntries = state.entries.filter(entry => entry.status === 'active').length;
  const countdown = useCountdown(state.next?.scheduledAt);
  const wins = state.summary?.wins ?? 0;
  const losses = state.summary?.losses ?? 0;
  const entryBars = useMemo(() => {
    const counts = new Map(state.entries.map(entry => [entry._id, entry.status]));
    return ENTRY_BUCKETS
      .map(bucket => ({ ...bucket, value: [...counts.values()].filter(status => bucket.statuses.includes(status)).length }))
      .filter(bucket => bucket.value > 0)
      .map(bucket => ({ label: bucket.label, tone: bucket.tone, value: bucket.value, total: state.entries.length }));
  }, [state.entries]);

  return (
    <Page className="dashboard-overview">
      <PageHeader overview
        title={`Ready to play, ${playerName(currentUser.profile)}?`}
        description="Your next tournament match, entries that need you, and your record."
        actions={<Link to="/player/book" className="inline-flex min-h-9 items-center rounded-lg bg-brand-accent px-3 text-sm font-medium text-white hover:bg-[#094d12] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">Book a court</Link>}
      />
      {state.error && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
      {state.loading ? <p role="status" className="text-sm text-muted-foreground">Loading your dashboard…</p> : (
        <>
          <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
            <StatCard title="Active entries" value={String(activeEntries)} icon={ClipboardList} />
            <StatCard title="Tournaments joined" value={String(state.summary?.tournaments ?? 0)} icon={Trophy} />
            <StatCard title="Matches won" value={String(state.summary?.wins ?? 0)} icon={Swords} accent="green" />
            <StatCard title="Matches lost" value={String(state.summary?.losses ?? 0)} icon={Swords} accent="red" />
          </div>
          <div className="grid items-start gap-4 xl:grid-cols-3">
            <Card size="sm" className="bg-card shadow-sm">
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle className="text-base font-semibold text-foreground">Next match</CardTitle>
                  <Link to="/player/matches" className="admin-dashboard-link text-sm">Matches <ArrowUpRight size={15} aria-hidden="true" /></Link>
                </div>
              </CardHeader>
              <CardContent>
                {state.next ? (
                  <div className="flex min-w-0 items-start gap-3">
                    <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-brand-accent/10 text-brand-accent"><CalendarDays size={17} /></div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-foreground" title={state.next.tournament}>{state.next.tournament}</p>
                      <p className="break-words text-sm text-muted-foreground">vs {state.next.opponent.join(' / ') || 'opponent to be decided'} · {state.next.opponentTeam}</p>
                      <p className="text-xs text-muted-foreground">{state.next.court} · {manila(state.next.scheduledAt)} (Manila)</p>
                    </div>
                    {countdown && (
                      <span className="live-pulse inline-flex shrink-0 items-center gap-1.5 rounded-full bg-brand-accent/10 px-2.5 py-1 text-xs font-semibold tabular-nums text-brand-accent">
                        <Clock size={13} aria-hidden="true" /> {countdown}
                      </span>
                    )}
                  </div>
                ) : <p className="text-sm text-muted-foreground">No upcoming tournament match. <Link to="/player/tournaments" className="text-brand-accent hover:underline">Browse tournaments</Link>.</p>}
              </CardContent>
            </Card>
            <Card size="sm" className="bg-card shadow-sm">
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle className="text-base font-semibold text-foreground">Record</CardTitle>
                  <Link to="/player/history?tab=record" className="admin-dashboard-link text-sm">Full record <ArrowUpRight size={15} aria-hidden="true" /></Link>
                </div>
              </CardHeader>
              <CardContent>
                {wins + losses === 0 ? <p className="py-4 text-sm text-muted-foreground">Your match record will appear after your first tournament result.</p>
                  : <DashboardDonut centerValue={wins + losses} centerLabel="Decided"
                    segments={[{ label: 'Won', value: wins, tone: 'green' }, { label: 'Lost', value: losses, tone: 'gray' }]} />}
              </CardContent>
            </Card>
            <Card size="sm" className="bg-card shadow-sm">
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle className="text-base font-semibold text-foreground">Needs your action</CardTitle>
                  {needsAction.length > 0 && <span className="live-pulse text-sm font-semibold tabular-nums text-red-600 dark:text-red-400">{needsAction.length}</span>}
                  <Link to="/player/entries" className="admin-dashboard-link text-sm">My entries <ArrowUpRight size={15} aria-hidden="true" /></Link>
                </div>
              </CardHeader>
              <CardContent className="divide-y divide-border">
                {needsAction.length === 0 ? <p className="text-sm text-muted-foreground">Nothing to do right now.</p>
                  : needsAction.slice(0, 5).map(entry => (
                    <div key={entry._id} className="min-w-0 py-2.5 first:pt-0 last:pb-0">
                      <p className="truncate text-sm font-medium text-foreground" title={entry.tournament?.name}>{entry.tournament?.name ?? 'Tournament'}</p>
                      <p className="text-xs text-muted-foreground">{entry.canRespond ? 'Partner invite waiting for your answer' : 'Payment due'}{entry.entryCode ? ` · ${entry.entryCode}` : ''}</p>
                    </div>
                  ))}
              </CardContent>
            </Card>
          </div>
          {entryBars.length > 0 && (
            <Card size="sm" className="bg-card shadow-sm">
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle className="text-base font-semibold text-foreground">Entries overview</CardTitle>
                  <Link to="/player/entries" className="admin-dashboard-link text-sm">My entries <ArrowUpRight size={15} aria-hidden="true" /></Link>
                </div>
              </CardHeader>
              <CardContent className="grid gap-6 md:grid-cols-2">
                <DashboardBars rows={entryBars} />
                <p className="text-sm text-muted-foreground">{activeEntries} active {activeEntries === 1 ? 'entry' : 'entries'} holding {activeEntries === 1 ? 'a slot' : 'slots'}.</p>
              </CardContent>
            </Card>
          )}
          {!state.error && <PlayerMatchRecord summary={state.summary} entries={state.recordEntries} />}
        </>
      )}
    </Page>
  );
}
