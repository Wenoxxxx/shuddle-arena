import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Activity, ArrowUpRight, CalendarDays, Clock, DollarSign } from 'lucide-react';
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from 'recharts';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/Button';
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent } from '../../components/ui/chart';
import { Skeleton } from '../../components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../components/ui/table';
import StatCard from '../../components/dashboard/StatCard';
import StatSkeleton from '../../components/dashboard/StatSkeleton';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import { useApiQuery } from '../../hooks/use-api-query';
import { dateKey } from '../../lib/calendar-date';

const timeOf = value => new Date(value).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
const peso = value => `₱${Number(value).toLocaleString()}`;
const label = value => String(value).replaceAll('_', ' ');
// Dot colour plus text label, so status never relies on colour alone.
const dot = { pending: 'bg-amber-500', confirmed: 'bg-blue-500', checked_in: 'bg-brand-accent', available: 'bg-brand-accent', booked: 'bg-blue-500', maintenance: 'bg-amber-500' };
const chartConfig = {
  hours: { label: 'Booked hours', theme: { light: '#0c6017', dark: '#8cd797' } },
  bookings: { label: 'Bookings', theme: { light: '#6fbf73', dark: '#4f9d57' } },
};

function StatusBadge({ status }) {
  return <Badge variant="outline" className="capitalize"><span aria-hidden="true" className={`size-1.5 rounded-full ${dot[status] ?? 'bg-muted-foreground/50'}`} />{label(status)}</Badge>;
}

function CardLink({ to, children }) {
  return <Button nativeButton={false} render={<Link to={to} />} variant="ghost" size="sm" className="gap-1 text-brand-accent">{children} <ArrowUpRight size={14} aria-hidden="true" /></Button>;
}

export default function Dashboard() {
  const today = dateKey(new Date());
  const courts = useApiQuery('/courts/all');
  // shortcut: first 100 bookings of the day only, add server-side totals if an arena exceeds that
  const bookings = useApiQuery(`/bookings?date=${today}&limit=100`);
  const summary = useApiQuery(`/bookings/summary?month=${today.slice(0, 7)}`);
  const [now] = useState(() => Date.now());
  const loading = courts.loading || bookings.loading;
  const error = courts.error || bookings.error || summary.error;

  const live = bookings.data.filter(booking => !['cancelled', 'no_show'].includes(booking.status));
  const upcoming = live.filter(booking => new Date(booking.endAt).getTime() >= now).sort((a, b) => new Date(a.startAt) - new Date(b.startAt));
  const paidToday = live.filter(booking => booking.paymentStatus === 'paid').reduce((sum, booking) => sum + Number(booking.amount ?? 0), 0);
  const online = courts.data.filter(court => ['available', 'booked'].includes(court.status)).length;
  const monthDays = summary.data.map(day => ({ ...day, hours: Math.round(day.bookedMinutes / 6) / 10 }));
  const monthHours = monthDays.reduce((sum, day) => sum + day.hours, 0);
  const todayByCourt = id => live.filter(booking => String(booking.courtId) === String(id)).length;

  return (
    <Page>
      <PageHeader
        title="Dashboard"
        description="Today's bookings, court status, and this month's utilization across your arena."
        actions={<Button nativeButton={false} render={<Link to="/court-owner/earnings" />} variant="outline" className="gap-2">View earnings <ArrowUpRight size={16} aria-hidden="true" /></Button>}
      />
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

      <section className="grid grid-cols-2 gap-3 xl:grid-cols-4" aria-label="Arena statistics">
        {loading ? [['Bookings today', CalendarDays], ['Paid today', DollarSign], ['Courts online', Activity], ['Booked hours this month', Clock]].map(([title, icon]) => <StatSkeleton key={title} title={title} icon={icon} />) : <>
          <StatCard title="Bookings today" value={String(live.length)} icon={CalendarDays} accent="blue" trendLabel={`${upcoming.length} still ahead`} />
          <StatCard title="Paid today (PHP)" value={peso(paidToday)} icon={DollarSign} accent="amber" trendLabel="from today's bookings" />
          <StatCard title="Courts online" value={`${online} / ${courts.data.length}`} icon={Activity} accent="teal" trendLabel="available or booked" />
          <StatCard title="Booked hours this month" value={summary.loading ? '—' : monthHours.toLocaleString()} icon={Clock} accent="green" trendLabel="active bookings" />
        </>}
      </section>

      <div className="grid items-stretch gap-4 lg:grid-cols-[minmax(0,1.7fr)_minmax(260px,1fr)]">
        <Card size="sm">
          <CardHeader>
            <CardTitle>Booked hours</CardTitle>
            <CardDescription>Hours and bookings per day, this month</CardDescription>
            <CardAction><CardLink to="/court-owner/schedule">Schedule</CardLink></CardAction>
          </CardHeader>
          <CardContent>
            {summary.loading ? <div role="status" aria-label="Loading booked hours"><Skeleton className="h-64 w-full" /></div> : monthDays.length ? (
              <ChartContainer config={chartConfig} className="aspect-auto h-64 w-full">
                <AreaChart data={monthDays} margin={{ top: 4, right: 4, bottom: 0, left: -14 }}>
                  <defs><linearGradient id="ownerHoursFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--color-hours)" stopOpacity={0.35} /><stop offset="100%" stopColor="var(--color-hours)" stopOpacity={0.02} /></linearGradient></defs>
                  <CartesianGrid vertical={false} />
                  <XAxis dataKey="date" tickLine={false} axisLine={false} tickFormatter={value => String(value).slice(5)} minTickGap={24} />
                  <YAxis tickLine={false} axisLine={false} width={44} />
                  <ChartTooltip content={<ChartTooltipContent labelFormatter={value => `Day ${String(value).slice(5)}`} />} />
                  <ChartLegend content={<ChartLegendContent />} />
                  <Area type="monotone" dataKey="hours" stroke="var(--color-hours)" strokeWidth={2} fill="url(#ownerHoursFill)" />
                  <Area type="monotone" dataKey="bookings" stroke="var(--color-bookings)" strokeWidth={2} strokeDasharray="6 3" fill="none" />
                </AreaChart>
              </ChartContainer>
            ) : <p className="py-10 text-center text-sm text-muted-foreground">No bookings this month yet.</p>}
          </CardContent>
        </Card>

        <Card size="sm">
          <CardHeader>
            <CardTitle>Courts</CardTitle>
            <CardDescription>Status and bookings today</CardDescription>
            <CardAction><CardLink to="/court-owner/courts">Manage</CardLink></CardAction>
          </CardHeader>
          <CardContent>
            {loading ? <div role="status" aria-label="Loading courts" className="space-y-3">{Array.from({ length: 3 }, (_, index) => <Skeleton key={index} className="h-10 w-full" />)}</div> : courts.data.length ? <ol className="divide-y divide-border">{courts.data.map(court => (
              <li key={court._id} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{court.name}</p><p className="text-xs capitalize text-muted-foreground"><span className="tabular-nums">{todayByCourt(court._id)}</span> today · <span className="tabular-nums">{peso(court.hourlyRate ?? 0)}</span>/hr · {court.type}</p></div>
                <StatusBadge status={court.status} />
              </li>
            ))}</ol> : <p className="py-8 text-center text-sm text-muted-foreground">No courts configured yet.</p>}
          </CardContent>
        </Card>
      </div>

      <Card size="sm">
        <CardHeader>
          <CardTitle>Upcoming today</CardTitle>
          <CardDescription>Next bookings in start order</CardDescription>
          <CardAction><CardLink to="/court-owner/bookings">All bookings</CardLink></CardAction>
        </CardHeader>
        <CardContent>
          {loading ? <div role="status" aria-label="Loading bookings" className="space-y-2">{Array.from({ length: 4 }, (_, index) => <Skeleton key={index} className="h-9 w-full" />)}</div> : upcoming.length ? (
            <Table>
              <TableHeader><TableRow><TableHead>Time</TableHead><TableHead>Player</TableHead><TableHead>Court</TableHead><TableHead className="text-right">Status</TableHead></TableRow></TableHeader>
              <TableBody>{upcoming.slice(0, 8).map(booking => (
                <TableRow key={booking._id}>
                  <TableCell className="tabular-nums"><time dateTime={booking.startAt}>{timeOf(booking.startAt)}</time>–<time dateTime={booking.endAt}>{timeOf(booking.endAt)}</time></TableCell>
                  <TableCell className="font-medium">{booking.playerName ?? booking.guestName ?? 'Guest'}</TableCell>
                  <TableCell className="text-muted-foreground">{booking.courtName}</TableCell>
                  <TableCell className="text-right"><StatusBadge status={booking.status} /></TableCell>
                </TableRow>
              ))}</TableBody>
            </Table>
          ) : <p className="py-6 text-center text-sm text-muted-foreground">No more bookings today.</p>}
        </CardContent>
      </Card>
    </Page>
  );
}
