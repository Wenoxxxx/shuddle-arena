import { Link } from 'react-router-dom';
import { Activity, CalendarDays, Clock3, UserCheck } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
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
const courtTone = { available: 'success', booked: 'info', maintenance: 'warning', inactive: 'danger' };

export default function Dashboard() {
  return <StaffBoard />;
}

function StaffBoard() {
  const courts = useApiQuery('/courts/all');
  const today = dateKey(new Date());
  const bookings = useApiQuery(`/bookings?date=${today}&limit=100`);
  const loading = courts.loading || bookings.loading;
  const error = courts.error || bookings.error;

  const live = bookings.data.filter(booking => !['cancelled', 'no_show'].includes(booking.status));
  const upcoming = [...live].filter(booking => new Date(booking.endAt).getTime() >= NOW).sort((a, b) => new Date(a.startAt) - new Date(b.startAt));
  const next = upcoming[0];
  const checkedIn = live.filter(booking => booking.status === 'checked_in').length;

  return (
    <Page>
      <PageHeader
        title="Today at the arena"
        description="Keep the courts moving and the next players ready."
        actions={
          <Button size="sm" className="h-9 rounded-full bg-brand-accent px-4 text-sm font-medium text-white shadow-sm hover:bg-[#094d12]"><Link to="/staff/schedule" className="flex items-center gap-2">New check-in</Link></Button>
        }
      />
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        {loading ? [["Today's check-ins", UserCheck], ["Active courts", Activity], ["Bookings today", CalendarDays], ["Next booking", Clock3]].map(([title, icon]) => <StatSkeleton key={title} title={title} icon={icon} />) : <>
        <StatCard title="Today's check-ins" value={checkedIn} icon={UserCheck} accent="green" trendLabel={`${live.length} on the books`} />
        <StatCard title="Active courts" value={`${courts.data.filter(court => ['available', 'booked'].includes(court.status)).length} / ${courts.data.length}`} icon={Activity} accent="teal" trendLabel="arena courts" />
        <StatCard title="Bookings today" value={live.length} icon={CalendarDays} accent="blue" trendLabel={today} />
        <StatCard title="Next booking" value={next ? timeOf(next.startAt) : '—'} icon={Clock3} accent="amber" trendLabel={next ? `${next.courtName} · ${next.playerName}` : 'Nothing scheduled'} />
        </>}
      </div>

      <div className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="min-w-0 space-y-4">
          <Card size="sm">
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="space-y-1"><CardTitle>Check-in queue</CardTitle><CardDescription>Next arrivals in order</CardDescription></div>
                <Button variant="link" size="sm" className="h-auto p-0 text-brand-accent"><Link to="/staff/schedule">View all</Link></Button>
              </div>
            </CardHeader>
            <CardContent className="divide-y divide-border">
              {loading ? Array.from({ length: 4 }, (_, index) => <div key={index} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0"><Skeleton className="h-4 w-12" /><div className="flex-1 space-y-1.5"><Skeleton className="h-4 w-2/5" /><Skeleton className="h-3 w-3/5" /></div><Skeleton className="h-6 w-20 rounded-full" /></div>) : upcoming.length ? upcoming.slice(0, 5).map(booking => (
                <div key={booking._id} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                  <span className="w-12 shrink-0 text-sm font-semibold tabular-nums">{timeOf(booking.startAt)}</span>
                  <div className="min-w-0 flex-1"><p className="text-sm font-medium">{booking.playerName}</p><p className="text-xs text-muted-foreground">{booking.courtName}</p></div>
                  <StatusPill tone={statusTone[booking.status] ?? 'neutral'}>{String(booking.status).replaceAll('_', ' ')}</StatusPill>
                </div>
              )) : <p className="py-6 text-center text-sm text-muted-foreground">No more bookings today.</p>}
            </CardContent>
          </Card>
          <Card size="sm">
            <CardHeader><CardTitle>Shift notes</CardTitle><CardDescription>Keep the next handoff clear</CardDescription></CardHeader>
            <CardContent className="text-sm leading-relaxed text-muted-foreground">No-show bookings stay visible in the queue until the day rolls over. Confirm pending bookings before their start time so the schedule stays accurate.</CardContent>
          </Card>
        </div>
        <Card size="sm">
          <CardHeader><CardTitle>Court status</CardTitle><CardDescription>Live operational status</CardDescription></CardHeader>
          <CardContent className="divide-y divide-border">
            {loading ? Array.from({ length: 4 }, (_, index) => <div key={index} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0"><Skeleton className="size-4 rounded" /><div className="flex-1 space-y-1.5"><Skeleton className="h-4 w-1/3" /><Skeleton className="h-3 w-2/3" /></div><Skeleton className="h-6 w-20 rounded-full" /></div>) : courts.data.length ? courts.data.map(court => (
              <div key={court._id} className="flex flex-wrap items-center gap-2 py-2.5 first:pt-0 last:pb-0">
                <Activity size={16} className="shrink-0 text-brand-accent" />
                <div className="min-w-0 flex-1 basis-28"><p className="text-sm font-medium">{court.name}</p><p className="text-xs leading-relaxed text-muted-foreground">{court.openTime ?? '08:00'}–{court.closeTime ?? '22:00'}{court.statusNote ? ` · ${court.statusNote}` : ''}</p></div>
                <StatusPill tone={courtTone[court.status] ?? 'neutral'}>{String(court.status).replaceAll('_', ' ')}</StatusPill>
              </div>
            )) : <p className="py-6 text-center text-sm text-muted-foreground">No courts configured yet.</p>}
          </CardContent>
        </Card>
      </div>
    </Page>
  );
}
