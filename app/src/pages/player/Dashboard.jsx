import { playerName } from '../../../../shared/player-name.mjs';
import { CalendarDays, ClipboardList, Clock, Swords, Trophy } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import StatCard from '../../components/dashboard/StatCard';
import StatSkeleton from '../../components/dashboard/StatSkeleton';
import DashboardDonut from '../../components/dashboard/DashboardDonut';
import DashboardBars from '../../components/dashboard/DashboardBars';
import SectionCard from '../../components/dashboard/SectionCard';
import ListItemCard, { EmptyState } from '../../components/dashboard/ListItemCard';
import PlayerMatchRecord from '../../components/dashboard/PlayerMatchRecord';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import { useAuth } from '../../app/auth';
import { useSkeletonTiming } from '../../hooks/use-skeleton-timing';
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
  const skeleton = useSkeletonTiming(state.loading);

  return (
    <Page className="dashboard-overview">
      <PageHeader overview
        title={`Ready to play, ${playerName(currentUser.profile)}?`}
        description="Your next tournament match, entries that need you, and your record."
        actions={<Link to="/player/book" className="inline-flex min-h-9 items-center justify-center rounded-lg bg-brand-accent px-3 text-sm font-medium text-white hover:bg-[#094d12] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">Book a court</Link>}
      />
      {state.error && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
      {skeleton ? <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4" aria-label="Loading player statistics">{['Active entries', 'Tournaments joined', 'Matches won', 'Matches lost'].map(title => <StatSkeleton key={title} title={title} icon={Trophy} />)}</div>
        : !state.loading ? (
        <>
          <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4" aria-label="Player statistics">
            <StatCard title="Active entries" value={String(activeEntries)} icon={ClipboardList} revealIndex={0} />
            <StatCard title="Tournaments joined" value={String(state.summary?.tournaments ?? 0)} icon={Trophy} revealIndex={1} />
            <StatCard title="Matches won" value={String(state.summary?.wins ?? 0)} icon={Swords} accent="green" revealIndex={2} />
            <StatCard title="Matches lost" value={String(state.summary?.losses ?? 0)} icon={Swords} accent="red" revealIndex={3} />
          </div>
          <div className="grid gap-4 xl:grid-cols-3">
            <SectionCard title="Next match" viewAll={{ to: '/player/matches', label: 'Matches' }} revealIndex={4}>
              {state.next ? (
                <div className="flex min-w-0 items-start gap-3 max-sm:flex-wrap">
                  <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-brand-accent/10 text-brand-accent"><CalendarDays size={17} /></div>
                  <div className="min-w-0 flex-1 max-sm:basis-[calc(100%-3rem)]">
                    <p className="line-clamp-2 text-sm font-semibold text-foreground sm:line-clamp-1" title={state.next.tournament}>{state.next.tournament}</p>
                    <p className="break-words text-sm text-muted-foreground">vs {state.next.opponent.join(' / ') || 'opponent to be decided'} · {state.next.opponentTeam}</p>
                    <p className="text-xs text-muted-foreground">{state.next.court} · {manila(state.next.scheduledAt)} (Manila)</p>
                  </div>
                  {countdown && (
                    <span className="live-pulse inline-flex shrink-0 max-sm:ml-12 items-center gap-1.5 rounded-full bg-brand-accent/10 px-2.5 py-1 text-xs font-semibold tabular-nums text-brand-accent">
                      <Clock size={13} aria-hidden="true" /> {countdown}
                    </span>
                  )}
                </div>
              ) : <EmptyState icon={CalendarDays} title="No upcoming tournament match." action={{ to: '/player/tournaments', label: 'Browse tournaments' }} />}
            </SectionCard>
            <SectionCard title="Record" viewAll={{ to: '/player/history?tab=record', label: 'Full record' }} revealIndex={5} className="max-md:hidden">
              {wins + losses === 0 ? <EmptyState icon={Trophy} title="Your match record will appear after your first tournament result." />
                : <DashboardDonut centerValue={wins + losses} centerLabel="Decided"
                  segments={[{ label: 'Won', value: wins, tone: 'green' }, { label: 'Lost', value: losses, tone: 'gray' }]} />}
            </SectionCard>
            <SectionCard title="Needs your action" viewAll={{ to: '/player/entries', label: 'My entries' }} revealIndex={6}
              action={needsAction.length > 0 && <span className="live-pulse text-sm font-semibold tabular-nums text-red-600 dark:text-red-400">{needsAction.length}</span>}>
              {needsAction.length === 0 ? <EmptyState icon={ClipboardList} title="Nothing to do right now." />
                : <ol className="space-y-1">{needsAction.slice(0, 5).map((entry, index) => (
                  <li key={entry._id} className="reveal" style={{ '--reveal-index': index }}>
                    <ListItemCard
                      to={entry.canPay ? `/player/entries/${entry._id}/payment` : `/player/entries?entryId=${entry._id}`}
                      title={entry.tournament?.name ?? 'Tournament'}
                      meta={`${entry.canRespond ? 'Partner invite waiting for your answer' : 'Payment due'}${entry.entryCode ? ` · ${entry.entryCode}` : ''}`}
                    />
                  </li>
                ))}</ol>}
            </SectionCard>
          </div>
          {entryBars.length > 0 && (
            <SectionCard title="Entries overview" viewAll={{ to: '/player/entries', label: 'My entries' }} revealIndex={7}>
              <div className="grid gap-6 md:grid-cols-2">
                <DashboardBars rows={entryBars} />
                <p className="text-sm text-muted-foreground">{activeEntries} active {activeEntries === 1 ? 'entry' : 'entries'} holding {activeEntries === 1 ? 'a slot' : 'slots'}.</p>
              </div>
            </SectionCard>
          )}
          {!state.error && <PlayerMatchRecord summary={state.summary} entries={state.recordEntries} />}
        </>
      ) : null}
    </Page>
  );
}
