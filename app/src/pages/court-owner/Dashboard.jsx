import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Activity, ArrowUpRight, CalendarDays, Clock, DollarSign, Wallet } from 'lucide-react';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/Button';
import StatCard from '../../components/dashboard/StatCard';
import StatSkeleton from '../../components/dashboard/StatSkeleton';
import DashboardTrend from '../../components/dashboard/DashboardTrend';
import SectionCard from '../../components/dashboard/SectionCard';
import ListItemCard, { EmptyState } from '../../components/dashboard/ListItemCard';
import { ChartSkeleton, ListRowsSkeleton } from '../../components/dashboard/SkeletonBlocks';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import { useApiQuery } from '../../hooks/use-api-query';
import { useSkeletonTiming } from '../../hooks/use-skeleton-timing';
import { arenaDateKey, formatArenaTime } from '../../lib/calendar-date';

const peso = value => `₱${Number(value).toLocaleString()}`;
const label = value => String(value).replaceAll('_', ' ');
// Dot colour plus text label, so status never relies on colour alone.
const dot = { pending: 'bg-amber-500', confirmed: 'bg-blue-500', checked_in: 'bg-brand-accent', available: 'bg-brand-accent', booked: 'bg-blue-500', maintenance: 'bg-amber-500' };
const chartMetrics = [
  { key: 'hours', label: 'Booked hours', format: value => `${value.toLocaleString('en-PH', { maximumFractionDigits: 1 })} hr`, decimals: true },
  { key: 'bookings', label: 'Bookings', format: value => value.toLocaleString('en-PH') },
];

function StatusBadge({ status }) {
  const isActive = status === 'available' || status === 'booked';
  return <Badge variant="outline" className="capitalize"><span aria-hidden="true" className={`size-1.5 rounded-full ${dot[status] ?? 'bg-muted-foreground/50'}${isActive ? ' court-dot-active' : ''}`} />{label(status)}</Badge>;
}

export default function Dashboard() {
  const today = arenaDateKey(new Date());
  const monthStart = `${today.slice(0, 7)}-01`;
  const lastDay = new Date(`${monthStart}T00:00:00Z`);
  lastDay.setUTCMonth(lastDay.getUTCMonth() + 1, 0);
  const courts = useApiQuery('/courts/all');
  // shortcut: first 100 bookings of the day only, add server-side totals if an arena exceeds that
  const bookings = useApiQuery(`/bookings?date=${today}&limit=100`);
  const summary = useApiQuery(`/bookings/summary?month=${today.slice(0, 7)}`);
  const revenue = useApiQuery(`/bookings/revenue?month=${today.slice(0, 7)}`);
  const [now] = useState(() => Date.now());
  const loading = courts.loading || bookings.loading || summary.loading || revenue.loading;
  const skeleton = useSkeletonTiming(loading);
  const chartSkeleton = useSkeletonTiming(summary.loading);
  const error = courts.error || bookings.error || summary.error || revenue.error;

  const live = bookings.data.filter(booking => !['cancelled', 'no_show'].includes(booking.status));
  const upcoming = live.filter(booking => new Date(booking.endAt).getTime() >= now).sort((a, b) => new Date(a.startAt) - new Date(b.startAt));
  const paidToday = live.filter(booking => booking.paymentStatus === 'paid').reduce((sum, booking) => sum + Number(booking.amount ?? 0), 0);
  const paidBookings = revenue.data.payments?.find(item => item.status === 'paid')?.count ?? 0;
  const online = courts.data.filter(court => ['available', 'booked'].includes(court.status)).length;
  const monthDays = summary.data.map(day => ({ ...day, hours: day.bookedMinutes / 60 }));
  const monthHours = monthDays.reduce((sum, day) => sum + day.hours, 0);
  const todayByCourt = id => live.filter(booking => String(booking.courtId) === String(id)).length;

  return (
    <Page className="dashboard-overview">
      <PageHeader overview
        title="Arena overview"
        description="Today's bookings, court status, and this month's utilization across your arena."
        actions={<Button nativeButton={false} render={<Link to="/court-owner/earnings" />} variant="outline" className="gap-2">View earnings <ArrowUpRight size={16} aria-hidden="true" /></Button>}
      />
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

      <section className="grid grid-cols-2 gap-3 xl:grid-cols-4" aria-label="Arena statistics" aria-busy={loading} aria-live="polite">
        {skeleton ? [['Bookings today', CalendarDays], ['Booked hours this month', Clock], ['Paid today (PHP)', DollarSign], ['Revenue this month (PHP)', Wallet]].map(([title, icon]) => <StatSkeleton key={title} title={title} icon={icon} />)
          : !loading ? <>
            <StatCard title="Bookings today" value={String(live.length)} icon={CalendarDays} accent="blue" trendLabel={`${upcoming.length} still ahead`} revealIndex={0} />
            <StatCard title="Booked hours this month" value={summary.error ? '—' : monthHours.toLocaleString('en-PH', { maximumFractionDigits: 1 })} icon={Clock} accent="green" trendLabel="active bookings" revealIndex={1} />
            <StatCard title="Paid today (PHP)" value={peso(paidToday)} icon={DollarSign} accent="amber" trendLabel="from today's bookings" revealIndex={2} />
            <StatCard title="Revenue this month (PHP)" value={revenue.error ? '—' : peso(revenue.data.collected ?? 0)} icon={Wallet} accent="teal" trendLabel={revenue.error ? 'unavailable' : `${paidBookings} paid ${paidBookings === 1 ? 'booking' : 'bookings'}`} revealIndex={3} />
          </> : null}
      </section>

      <div className="grid items-stretch gap-4 lg:grid-cols-[minmax(0,1.7fr)_minmax(260px,1fr)]">
        <SectionCard title="Court utilization" subtitle="Scheduled court activity this month" viewAll={{ to: '/court-owner/schedule', label: 'Schedule' }} revealIndex={4}>
          {chartSkeleton ? <ChartSkeleton label="Loading court utilization" />
            : summary.error ? <p className="py-10 text-center text-sm text-muted-foreground">Court utilization is unavailable.</p>
              : <DashboardTrend rows={monthDays} from={monthStart} to={lastDay.toISOString().slice(0, 10)} metrics={chartMetrics} />}
        </SectionCard>

        <SectionCard title="Courts" subtitle={loading || courts.error ? 'Status and bookings today' : `${online} of ${courts.data.length} online · bookings today`} viewAll={{ to: '/court-owner/courts', label: 'Manage' }} revealIndex={5}>
          {skeleton ? <ListRowsSkeleton label="Loading courts" rows={3} /> : courts.data.length ? <ol className="space-y-1">{courts.data.map((court, index) => (
            <li key={court._id} className="reveal" style={{ '--reveal-index': index }}>
              <ListItemCard
                title={court.name}
                meta={`${todayByCourt(court._id)} today · ${peso(court.hourlyRate ?? 0)}/hr · ${court.type}`}
                right={<StatusBadge status={court.status} />}
              />
            </li>
          ))}</ol> : <EmptyState icon={Activity} title="No courts configured yet." action={{ to: '/court-owner/courts', label: 'Set up courts' }} />}
        </SectionCard>
      </div>

      <SectionCard title="Upcoming today" subtitle="Next bookings in start order (Manila time)" viewAll={{ to: '/court-owner/bookings', label: 'All bookings' }} revealIndex={6}>
        {skeleton ? <ListRowsSkeleton label="Loading bookings" rows={4} /> : upcoming.length ? (
          <ol className="space-y-1">{upcoming.slice(0, 8).map((booking, index) => (
            <li key={booking._id} className="reveal" style={{ '--reveal-index': index }}>
              <ListItemCard
                title={booking.playerName ?? booking.guestName ?? 'Guest'}
                meta={`${formatArenaTime(booking.startAt)}–${formatArenaTime(booking.endAt)} · ${booking.courtName}`}
                right={<StatusBadge status={booking.status} />}
              />
            </li>
          ))}</ol>
        ) : <EmptyState icon={CalendarDays} title="No more bookings today." action={{ to: '/court-owner/bookings', label: 'View all bookings' }} />}
      </SectionCard>
    </Page>
  );
}
