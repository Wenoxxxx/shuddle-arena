import { Link } from 'react-router-dom';
import { Activity, ArrowUpRight, CircleCheck, TicketX, UserCheck } from 'lucide-react';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/card';
import { Skeleton } from '../../components/ui/skeleton';
import StatCard from '../../components/dashboard/StatCard';
import StatSkeleton from '../../components/dashboard/StatSkeleton';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import StatusPill from '../../components/shared/StatusPill';
import { useApiQuery } from '../../hooks/use-api-query';
import { dateKey } from '../../lib/calendar-date';

const timeOf = value => new Date(value).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
const NOW = Date.now();
const statusTone = { pending: 'warning', confirmed: 'info', checked_in: 'success', completed: 'neutral', no_show: 'danger', cancelled: 'neutral' };

export default function Dashboard() {
  return <StaffBoard />;
}

function StaffBoard() {
  const courts = useApiQuery('/courts/all');
  const today = dateKey(new Date());
  const bookings = useApiQuery(`/bookings?date=${today}&limit=100`);
  const summary = useApiQuery(`/bookings/summary?month=${today.slice(0, 7)}`);
  const loading = courts.loading || bookings.loading;
  const error = courts.error || bookings.error || summary.error;

  const live = bookings.data.filter(booking => !['cancelled', 'no_show'].includes(booking.status));
  const upcoming = [...live].filter(booking => new Date(booking.endAt).getTime() >= NOW).sort((a, b) => new Date(a.startAt) - new Date(b.startAt));
  const checkedIn = live.filter(booking => booking.status === 'checked_in').length;
  const expected = live.filter(booking => ['pending', 'confirmed'].includes(booking.status)).length;
  const hourlyLoad = Array.from({ length: 14 }, (_, index) => {
    const hour = 8 + index;
    const count = live.filter(booking => new Date(booking.startAt).getHours() === hour).length;
    return { hour: `${String(hour).padStart(2, '0')}:00`, bookings: count };
  });
  const peakHour = hourlyLoad.reduce((peak, entry) => entry.bookings > peak.bookings ? entry : peak, hourlyLoad[0]);
  const monthDays = [...summary.data].sort((a, b) => a.date.localeCompare(b.date)).slice(-14);
  const activeCourts = courts.data.filter(court => ['available', 'booked'].includes(court.status)).length;
  const perCourtLoad = courts.data.map(court => ({
    name: court.name,
    bookings: live.filter(booking => String(booking.courtId) === String(court._id)).length,
  }));
  const noShows = bookings.data.filter(booking => booking.status === 'no_show').length;

  return (
    <Page>
      <PageHeader
        title="Today at the arena"
        description="Keep the courts moving and the next players ready."
      />
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

      <div className="grid items-stretch gap-4 xl:grid-cols-[minmax(0,360px)_minmax(0,3fr)_minmax(0,2fr)]" aria-label="Arena statistics">
        <div className="grid min-w-0 h-full auto-rows-fr grid-cols-2 gap-3 xl:grid-cols-2 [&_[data-slot=card]]:h-full">
          {loading ? [["Expected arrivals", UserCheck], ["Checked in", CircleCheck], ["No-shows", TicketX], ["Active courts", Activity]].map(([title, icon]) => <StatSkeleton key={title} title={title} icon={icon} />) : <>
          <StatCard title="Expected arrivals" value={String(expected)} icon={UserCheck} accent="blue" trendLabel="pending + confirmed" />
          <StatCard title="Checked in" value={String(checkedIn)} icon={CircleCheck} accent="green" trendLabel="on court now" />
          <StatCard title="No-shows" value={String(noShows)} icon={TicketX} accent="amber" trendLabel="needs follow-up" />
          <StatCard title="Active courts" value={`${activeCourts} / ${courts.data.length}`} icon={Activity} accent="teal" trendLabel="ready now" />
          </>}
        </div>
        <Card size="sm"><CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3"><div><CardTitle>Today's load by hour</CardTitle><p className="mt-1 text-xs text-muted-foreground">{peakHour.bookings ? `Peak at ${peakHour.hour} · ${peakHour.bookings} starting` : 'No bookings scheduled yet today'}</p></div><Link to="/staff/schedule" className="admin-dashboard-link">Full schedule <ArrowUpRight size={15} aria-hidden="true" /></Link></CardHeader><CardContent>
          {loading ? <div role="status" aria-label="Loading hourly load"><Skeleton className="h-56 w-full" /></div> : live.length ? <div className="h-56 w-full min-w-0"><ResponsiveContainer width="100%" height="100%"><BarChart data={hourlyLoad} margin={{ top: 4, right: 4, bottom: 0, left: -18 }}><CartesianGrid strokeDasharray="3 3" opacity={0.4} vertical={false} /><XAxis dataKey="hour" tickLine={false} axisLine={false} tick={{ fontSize: 10 }} interval={1} /><YAxis tickLine={false} axisLine={false} tick={{ fontSize: 11 }} allowDecimals={false} width={40} /><Tooltip formatter={value => [value, 'Bookings']} labelFormatter={label => `${label} today`} /><Bar dataKey="bookings" fill="#0c6017" radius={[6, 6, 0, 0]} maxBarSize={22} /></BarChart></ResponsiveContainer></div> : <p className="py-10 text-center text-sm text-muted-foreground">No bookings today.</p>}
        </CardContent></Card>
        <Card size="sm"><CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3"><div><CardTitle>Courts</CardTitle><p className="mt-1 text-xs text-muted-foreground">Bookings per court today · {activeCourts} of {courts.data.length} ready</p></div><Link to="/staff/courts" className="admin-dashboard-link">Manage courts <ArrowUpRight size={15} aria-hidden="true" /></Link></CardHeader><CardContent>
          {loading ? <div role="status" aria-label="Loading court counts" className="grid grid-cols-2 gap-3">{Array.from({ length: 4 }, (_, index) => <Skeleton key={index} className="h-20 w-full rounded-2xl" />)}</div> : courts.data.length ? <ol className="grid grid-cols-2 gap-3">{perCourtLoad.map(entry => (
            <li key={entry.name} className="card-tint group relative overflow-hidden rounded-2xl p-4 transition-colors">
              <span className="flex items-center gap-2 text-sm font-medium text-foreground"><Activity size={15} className="shrink-0 text-brand-accent" /><span className="min-w-0 truncate">{entry.name}</span></span>
              <span className="mt-2 block font-display text-3xl font-bold tabular-nums leading-none text-foreground">{entry.bookings}</span>
              <span className="mt-1 block text-xs text-muted-foreground">booking{entry.bookings === 1 ? '' : 's'} today</span>
            </li>
          ))}</ol> : <p className="py-8 text-center text-sm text-muted-foreground">No courts configured yet.</p>}
        </CardContent></Card>
      </div>

      <div className="grid items-stretch gap-4 lg:grid-cols-[minmax(0,1.7fr)_minmax(260px,1fr)]">
        <Card size="sm" className="flex h-full min-h-0 flex-col"><CardHeader className="flex shrink-0 flex-row flex-wrap items-center justify-between gap-3"><div><CardTitle>Check-in queue</CardTitle><p className="mt-1 text-xs text-muted-foreground">Next arrivals in order · {live.length} on the books</p></div><Link to="/staff/schedule" className="admin-dashboard-link">View all <ArrowUpRight size={15} aria-hidden="true" /></Link></CardHeader>
          <CardContent className="min-h-0 flex-1 divide-y divide-border overflow-y-auto">
            {loading ? Array.from({ length: 4 }, (_, index) => <div key={index} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0"><Skeleton className="h-4 w-12" /><div className="flex-1 space-y-1.5"><Skeleton className="h-4 w-2/5" /><Skeleton className="h-3 w-3/5" /></div><Skeleton className="h-6 w-20 rounded-full" /></div>) : upcoming.length ? upcoming.slice(0, 8).map(booking => (
              <div key={booking._id} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                <span className="w-12 shrink-0 text-sm font-semibold tabular-nums">{timeOf(booking.startAt)}</span>
                <div className="min-w-0 flex-1"><p className="text-sm font-medium">{booking.playerName}</p><p className="text-xs text-muted-foreground">{booking.courtName}</p></div>
                <StatusPill tone={statusTone[booking.status] ?? 'neutral'}>{String(booking.status).replaceAll('_', ' ')}</StatusPill>
              </div>
            )) : <p className="py-6 text-center text-sm text-muted-foreground">No more bookings today.</p>}
          </CardContent></Card>
        <Card size="sm" className="flex h-full min-h-0 flex-col"><CardHeader className="flex shrink-0 flex-row flex-wrap items-center justify-between gap-3"><div><CardTitle>Booked minutes</CardTitle><p className="mt-1 text-xs text-muted-foreground">Utilization · last 14 days</p></div><Link to="/staff/reports" className="admin-dashboard-link">Reports <ArrowUpRight size={15} aria-hidden="true" /></Link></CardHeader>
          <CardContent className="min-h-0 flex-1">
            {loading ? <Skeleton className="h-full min-h-44 w-full" /> : monthDays.length ? <div className="h-full min-h-44 w-full min-w-0"><ResponsiveContainer width="100%" height="100%"><AreaChart data={monthDays} margin={{ top: 4, right: 4, bottom: 0, left: -14 }}><defs><linearGradient id="staffMinutesFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#0c6017" stopOpacity={0.35} /><stop offset="100%" stopColor="#0c6017" stopOpacity={0.02} /></linearGradient></defs><CartesianGrid strokeDasharray="3 3" opacity={0.4} vertical={false} /><XAxis dataKey="date" tickLine={false} axisLine={false} tick={{ fontSize: 10 }} tickFormatter={value => String(value).slice(5)} minTickGap={24} /><YAxis tickLine={false} axisLine={false} tick={{ fontSize: 11 }} width={44} /><Tooltip formatter={value => [Number(value).toLocaleString(), 'Minutes']} labelFormatter={label => `Day ${label}`} /><Area type="monotone" dataKey="bookedMinutes" stroke="#0c6017" strokeWidth={2} fill="url(#staffMinutesFill)" /></AreaChart></ResponsiveContainer></div> : <p className="py-6 text-center text-sm text-muted-foreground">No utilization data this month.</p>}
          </CardContent></Card>
      </div>
    </Page>
  );
}
