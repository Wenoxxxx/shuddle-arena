import { Link } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { Activity, ArrowUpRight, CircleCheck, TicketX, UserCheck } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from 'recharts';
import { ChartContainer, ChartTooltip, ChartTooltipContent } from '../../components/ui/chart';
import { Skeleton } from '../../components/ui/skeleton';
import { Button } from '../../components/ui/Button';
import StatCard from '../../components/dashboard/StatCard';
import StatSkeleton from '../../components/dashboard/StatSkeleton';
import DashboardTrend from '../../components/dashboard/DashboardTrend';
import SectionCard from '../../components/dashboard/SectionCard';
import ListItemCard, { EmptyState } from '../../components/dashboard/ListItemCard';
import { ChartSkeleton, ListRowsSkeleton } from '../../components/dashboard/SkeletonBlocks';
import BookingDialog from '../../components/shared/BookingDialog';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import StatusPill from '../../components/shared/StatusPill';
import { useApiQuery } from '../../hooks/use-api-query';
import { useSkeletonTiming } from '../../hooks/use-skeleton-timing';
import { arenaDateKey, clock12, formatArenaTime, shiftDateKey } from '../../lib/calendar-date';
import { arrivalNote, checkInQueue } from '../../lib/check-in-queue';
import { manilaParts } from '../../lib/manila-time';

const hourlyMetric = { bookings: { label: 'Bookings starting', color: 'var(--arena-ink)' } };
const usageMetrics = [
  { key: 'bookedHours', label: 'Hours booked', format: value => `${value.toLocaleString('en-PH', { maximumFractionDigits: 1 })} hr`, decimals: true },
  { key: 'bookings', label: 'Bookings', format: value => value.toLocaleString('en-PH', { maximumFractionDigits: 1 }) },
];
const QUEUE_LIMIT = 8;
const statusTone = { pending: 'warning', confirmed: 'info', checked_in: 'success', completed: 'neutral', no_show: 'danger', cancelled: 'neutral' };

export default function Dashboard() {
  return <StaffBoard />;
}

function StaffBoard() {
  const courts = useApiQuery('/courts/all');
  const today = arenaDateKey(new Date());
  const [now, setNow] = useState(() => Date.now());
  const [managed, setManaged] = useState(null);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);
  const [courtId, setCourtId] = useState('');
  const bookings = useApiQuery(`/bookings?date=${today}&limit=100`);
  const usageStart = shiftDateKey(today, -13);
  // 14 days can span two months, and the summary endpoint serves one month at a time.
  const summary = useApiQuery(`/bookings/summary?month=${today.slice(0, 7)}`);
  const earlierSummary = useApiQuery(`/bookings/summary?month=${usageStart.slice(0, 7)}`);
  const usageError = summary.error || earlierSummary.error;
  // Reloading after a booking change keeps the current rows on screen.
  const loading = courts.loading || (bookings.loading && !bookings.data.length);
  const skeleton = useSkeletonTiming(loading);
  const chartSkeleton = useSkeletonTiming((summary.loading && !summary.data.length) || (earlierSummary.loading && !earlierSummary.data.length));
  const error = courts.error || bookings.error || usageError;

  const live = bookings.data.filter(booking => !['cancelled', 'no_show'].includes(booking.status));
  const upcoming = checkInQueue(bookings.data, now);
  const selectedCourt = courts.data.find(court => String(court._id) === courtId);
  const queue = selectedCourt ? upcoming.filter(booking => String(booking.courtId) === courtId) : upcoming;
  const onCourt = queue.filter(booking => booking.status === 'checked_in').length;
  const checkedIn = live.filter(booking => booking.status === 'checked_in').length;
  const expected = live.filter(booking => ['pending', 'confirmed'].includes(booking.status)).length;
  const hourlyLoad = Array.from({ length: 24 }, (_, hour) => ({ hour: clock12(`${hour}:00`), bookings: 0 }));
  for (const booking of live) hourlyLoad[Number(manilaParts(booking.startAt).hour)].bookings += 1;
  const peakHour = hourlyLoad.reduce((peak, entry) => entry.bookings > peak.bookings ? entry : peak, hourlyLoad[0]);
  const usageRows = [...earlierSummary.data, ...summary.data].map(row => ({ ...row, bookedHours: row.bookedMinutes / 60 }));
  const activeCourts = courts.data.filter(court => ['available', 'booked'].includes(court.status)).length;
  const perCourtLoad = courts.data.map(court => ({
    id: String(court._id),
    name: court.name,
    bookings: live.filter(booking => String(booking.courtId) === String(court._id)).length,
  }));
  const noShows = bookings.data.filter(booking => booking.status === 'no_show').length;

  return (
    <Page className="dashboard-overview">
      <PageHeader overview
        title="Today at the arena"
        actions={<Button nativeButton={false} render={<Link to="/staff/schedule" />} variant="outline" className="gap-2">Open schedule <ArrowUpRight size={16} aria-hidden="true" /></Button>}
        description="Today's bookings, court availability, and arrivals in Manila time."
      />
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

      <div className="grid items-stretch gap-4 lg:grid-cols-[minmax(0,1.7fr)_minmax(260px,1fr)]" aria-label="Arena statistics" aria-busy={loading} aria-live="polite">
        <div className="grid min-w-0 auto-rows-fr grid-cols-2 gap-3 sm:grid-cols-4 lg:col-span-2 [&_[data-slot=card]]:h-full">
          {skeleton ? [["Expected arrivals", UserCheck], ["Checked in", CircleCheck], ["No-shows", TicketX], ["Active courts", Activity]].map(([title, icon]) => <StatSkeleton key={title} title={title} icon={icon} />) : !loading ? <>
          <StatCard title="Expected arrivals" value={String(expected)} icon={UserCheck} accent="blue" trendLabel="pending + confirmed" revealIndex={0} />
          <StatCard title="Checked in" value={String(checkedIn)} icon={CircleCheck} accent="green" trendLabel="on court now" revealIndex={1} />
          <StatCard title="No-shows" value={String(noShows)} icon={TicketX} accent="amber" trendLabel="needs follow-up" revealIndex={2} />
          <StatCard title="Active courts" value={`${activeCourts} / ${courts.data.length}`} icon={Activity} accent="teal" trendLabel="ready now" revealIndex={3} />
          </> : null}
        </div>
        <SectionCard title="Today's load by hour" subtitle={peakHour.bookings ? `Peak at ${peakHour.hour} · ${peakHour.bookings} starting` : 'No bookings scheduled yet today'}
          viewAll={{ to: '/staff/schedule', label: 'Full schedule' }} revealIndex={4}>
          {skeleton ? <ChartSkeleton label="Loading hourly load" /> : live.length ? (
            <ChartContainer config={hourlyMetric} className="aspect-auto h-56 w-full min-w-0">
              <BarChart accessibilityLayer data={hourlyLoad} margin={{ top: 4, right: 10, bottom: 0, left: 0 }}>
                <CartesianGrid vertical={false} />
                <XAxis dataKey="hour" tickLine={false} axisLine={false} minTickGap={19} />
                <YAxis tickLine={false} axisLine={false} allowDecimals={false} width={28} />
                <ChartTooltip content={<ChartTooltipContent />} />
                <Bar dataKey="bookings" fill="var(--color-bookings)" radius={[8, 8, 4, 4]} maxBarSize={22} isAnimationActive={true} />
              </BarChart>
            </ChartContainer>
          ) : <EmptyState icon={Activity} title="No bookings today." />}
        </SectionCard>
        <SectionCard title="Courts" subtitle={`${activeCourts} of ${courts.data.length} ready · Select a court to filter the queue`}
          viewAll={{ to: '/staff/courts', label: 'Manage courts' }} revealIndex={5}>
          {skeleton ? <div role="status" aria-label="Loading court counts" className="grid grid-cols-2 gap-3">{Array.from({ length: 4 }, (_, index) => <Skeleton key={index} className="shimmer h-20 w-full rounded-2xl" />)}</div> : courts.data.length ? <ol className="grid grid-cols-2 gap-3">{perCourtLoad.map((entry, index) => (
            <li key={entry.id} className="reveal min-w-0" style={{ '--reveal-index': index }}><button type="button"
              className="glass-card h-full w-full p-3 text-left" data-tint={entry.id === courtId ? 'highlight' : undefined} aria-label={`${entry.name}, ${entry.bookings} bookings today`}
              aria-pressed={entry.id === courtId} aria-controls="staff-check-in-queue" onClick={() => setCourtId(id => id === entry.id ? '' : entry.id)}>
              <span className="flex items-center gap-2 text-sm font-medium text-foreground"><Activity size={15} className={`shrink-0 text-brand-accent${entry.bookings > 0 ? ' court-dot-active' : ''}`} /><span className="min-w-0 truncate">{entry.name}</span></span>
              <span className="mt-2 block font-display text-3xl font-bold tabular-nums leading-none text-foreground">{entry.bookings}</span>
              <span className="mt-1 block text-xs text-muted-foreground">booking{entry.bookings === 1 ? '' : 's'} today</span>
            </button></li>
          ))}</ol> : <EmptyState icon={Activity} title="No courts configured yet." />}
        </SectionCard>
      </div>

      <div className="grid items-stretch gap-4 lg:grid-cols-[minmax(0,1.7fr)_minmax(260px,1fr)]">
        <SectionCard title="Check-in queue" subtitle={`${selectedCourt?.name ?? 'All courts'} · ${queue.length - onCourt} to arrive · ${onCourt} checked in`}
          viewAll={{ to: '/staff/schedule', label: 'All check-ins' }} revealIndex={6}>
          {selectedCourt && <button type="button" className="mb-2 self-start text-sm font-medium text-brand-accent hover:underline" onClick={() => setCourtId('')}>Clear court filter</button>}
          <div id="staff-check-in-queue" className="max-h-96 min-h-0 flex-1 overflow-y-auto">
            {skeleton ? <ListRowsSkeleton label="Loading check-in queue" rows={4} /> : queue.length ? <ol className="space-y-1">{queue.slice(0, QUEUE_LIMIT).map((booking, index) => {
              const note = arrivalNote(booking, now);
              return <li key={booking._id} className="reveal" style={{ '--reveal-index': index }}>
                <ListItemCard
                  avatar={<span className="w-18 shrink-0 text-sm tabular-nums">
                    <time dateTime={booking.startAt} className="block font-semibold">{formatArenaTime(booking.startAt)}</time>
                    <span className="block text-xs text-muted-foreground">to {formatArenaTime(booking.endAt)}</span>
                  </span>}
                  title={booking.playerName}
                  meta={<span className="whitespace-normal">{note && <><strong className={`font-medium ${note.overdue ? 'text-destructive' : 'text-foreground'}`}>{note.text}</strong> · </>}{booking.courtName} · {String(booking.paymentStatus ?? 'unpaid').replaceAll('_', ' ')}</span>}
                  right={<span className="flex flex-col items-end gap-1.5 sm:flex-row sm:items-center sm:gap-3">
                    <StatusPill tone={statusTone[booking.status] ?? 'neutral'}>{String(booking.status).replaceAll('_', ' ')}</StatusPill>
                    <Button variant="outline" size="sm" onClick={() => setManaged(booking)}>Manage<span className="sr-only"> {booking.playerName}, {formatArenaTime(booking.startAt)}</span></Button>
                  </span>}
                />
              </li>;
            })}</ol> : <EmptyState icon={UserCheck} title={selectedCourt ? `No arrivals left for ${selectedCourt.name} today.` : 'No arrivals left today.'} />}
          </div>
          {!skeleton && queue.length > QUEUE_LIMIT && <p className="mt-2 px-3 text-xs text-muted-foreground">Showing {QUEUE_LIMIT} of {queue.length}</p>}
        </SectionCard>
        <SectionCard title="Court usage" subtitle="Hours and bookings per day · Last 14 days"
          viewAll={{ to: '/staff/reports', label: 'Reports' }} revealIndex={7}>
            {chartSkeleton ? <ChartSkeleton label="Loading court usage" />
              : usageError ? <p className="py-6 text-center text-sm text-muted-foreground">Court usage is unavailable.</p>
                : <DashboardTrend rows={usageRows} from={usageStart} to={today} metrics={usageMetrics} variant="bar" />}
        </SectionCard>
      </div>

      {managed && <BookingDialog
        day={new Date(managed.startAt)}
        courts={courts.data}
        booking={managed}
        onClose={() => setManaged(null)}
        onSaved={() => { setManaged(null); bookings.reload(); summary.reload(); }}
      />}
    </Page>
  );
}
