import { ArrowUpRight, CalendarDays, DollarSign, Home, Users } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import StatCard from '../../components/dashboard/StatCard';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import StatusPill from '../../components/shared/StatusPill';

const courtSummary = [
  { name: 'Court 01', type: 'Indoor badminton', bookings: '18 bookings', fill: '78%', status: 'Open' },
  { name: 'Court 02', type: 'Indoor badminton', bookings: '15 bookings', fill: '64%', status: 'Open' },
  { name: 'Court 03', type: 'Tournament court', bookings: '21 bookings', fill: '91%', status: 'Busy' },
];

const upcomingBookings = [
  { time: '09:00', court: 'Court 01', customer: 'Alyssa Morgan', duration: '1 hour', status: 'Confirmed' },
  { time: '11:30', court: 'Court 03', customer: 'Northside Smash Club', duration: '2 hours', status: 'Confirmed' },
  { time: '14:00', court: 'Court 02', customer: 'Marco Reyes', duration: '1 hour', status: 'Pending' },
  { time: '17:30', court: 'Court 01', customer: 'Jamie Santos', duration: '2 hours', status: 'Confirmed' },
];

export default function Dashboard() {
  return (
    <Page>
      <PageHeader
        eyebrow="Facility overview"
        title="Good morning, Court Owner"
        description="Here is what is happening across your courts today."
        actions={
          <Button size="sm" className="h-9 rounded-full bg-brand-accent px-4 text-sm font-medium text-white shadow-sm hover:bg-[#094d12]">
            Add a court
          </Button>
        }
      />

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <StatCard title="Today's bookings" value="24" icon={CalendarDays} trend="+8%" trendLabel="vs last week" />
        <StatCard title="Court utilization" value="76%" icon={Home} trend="+5%" trendLabel="this month" />
        <StatCard title="Monthly earnings" value="$8,420" icon={DollarSign} trend="+12%" trendLabel="vs last month" />
        <StatCard title="Active customers" value="318" icon={Users} trend="+21" trendLabel="this month" />
      </div>

      <div className="grid items-start gap-3 md:grid-cols-2 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Card size="sm">
          <CardHeader><CardTitle>Upcoming bookings</CardTitle><CardDescription>Your next scheduled reservations</CardDescription></CardHeader>
          <CardContent className="divide-y divide-border">
            {upcomingBookings.map((booking) => (
              <div key={`${booking.time}-${booking.court}`} className="flex flex-wrap items-center gap-3 py-3 first:pt-0 last:pb-0">
                <span className="w-12 shrink-0 text-sm font-semibold tabular-nums">{booking.time}</span>
                <div className="min-w-0 flex-1 basis-32">
                  <p className="text-sm font-medium">{booking.customer}</p>
                  <p className="text-xs text-muted-foreground">{booking.court} · {booking.duration}</p>
                </div>
                <StatusPill tone={booking.status === 'Pending' ? 'warning' : 'success'}>{booking.status}</StatusPill>
              </div>
            ))}
          </CardContent>
        </Card>
        <div className="min-w-0 space-y-3">
          <Card size="sm">
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="space-y-1"><CardTitle>Court performance</CardTitle><CardDescription>Utilization this month</CardDescription></div>
                <Button variant="link" size="sm" className="h-auto p-0 text-brand-accent">Manage courts</Button>
              </div>
            </CardHeader>
            <CardContent className="divide-y divide-border">
              {courtSummary.map((court) => (
                <div key={court.name} className="py-2.5 first:pt-0 last:pb-0">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0"><p className="text-sm font-medium">{court.name}</p><p className="text-xs text-muted-foreground">{court.type} · {court.bookings}</p></div>
                    <StatusPill tone={court.status === 'Busy' ? 'warning' : 'success'}>{court.status}</StatusPill>
                  </div>
                  <div className="mt-2 flex items-center gap-2">
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-brand-accent" style={{ width: court.fill }} /></div>
                    <span className="text-xs tabular-nums text-muted-foreground">{court.fill}</span>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
          <Card size="sm">
            <CardHeader><CardTitle>Earnings overview</CardTitle><CardDescription>Revenue over the last seven days</CardDescription></CardHeader>
            <CardContent>
              <div className="flex h-28 items-end gap-2 border-b border-border">
                {[44, 58, 48, 74, 62, 86, 68].map((height, index) => (
                  <div key={index} className="flex h-full flex-1 items-end rounded-t-sm bg-brand-accent/5">
                    <div className="w-full rounded-t-sm bg-brand-accent" style={{ height: `${height}%` }} />
                  </div>
                ))}
              </div>
              <div className="mt-2 flex justify-between text-xs text-muted-foreground"><span>Mon</span><span>Sun</span></div>
              <div className="mt-3 flex items-center gap-1 text-xs text-brand-accent"><ArrowUpRight size={14} /><span>12.4% increase this week</span></div>
            </CardContent>
          </Card>
        </div>
      </div>
    </Page>
  );
}
