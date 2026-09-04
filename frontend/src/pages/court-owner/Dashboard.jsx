import { ArrowUpRight, CalendarDays, DollarSign, Home, Users } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import StatCard from '../../components/dashboard/StatCard';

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
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-brand-accent">Facility overview</p>
          <h1 className="mt-1 font-display text-2xl font-bold text-brand-text">Good morning, Court Owner</h1>
          <p className="mt-2 text-sm text-muted-foreground">Here is what is happening across your courts today.</p>
        </div>
        <Button size="sm" className="h-9 rounded-full bg-brand-accent px-4 text-sm font-medium text-white shadow-sm hover:bg-[#094d12]">
          Add a court
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard title="Today's bookings" value="24" icon={CalendarDays} trend="+8%" trendLabel="vs last week" />
        <StatCard title="Court utilization" value="76%" icon={Home} trend="+5%" trendLabel="this month" />
        <StatCard title="Monthly earnings" value="$8,420" icon={DollarSign} trend="+12%" trendLabel="vs last month" />
        <StatCard title="Active customers" value="318" icon={Users} trend="+21" trendLabel="this month" />
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.2fr_0.8fr]">
        <Card className="border-0 bg-card shadow-sm">
          <CardHeader className="pb-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <CardTitle className="font-display text-xl text-foreground">Court performance</CardTitle>
                <CardDescription>Utilization across your facilities this month</CardDescription>
              </div>
              <Button variant="link" size="sm" className="h-auto p-0 text-brand-accent">Manage courts</Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {courtSummary.map((court) => (
              <div key={court.name} className="rounded-2xl border border-border bg-muted/20 p-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="font-medium text-foreground">{court.name}</p>
                    <p className="text-xs text-muted-foreground">{court.type} · {court.bookings}</p>
                  </div>
                  <span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${court.status === 'Busy' ? 'bg-amber-100 text-amber-700' : 'bg-green-100 text-green-700'}`}>
                    {court.status}
                  </span>
                </div>
                <div className="mt-3 flex items-center gap-3">
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
                    <div className="h-full rounded-full bg-brand-accent" style={{ width: court.fill }} />
                  </div>
                  <span className="w-10 text-right text-xs font-semibold text-muted-foreground">{court.fill}</span>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card className="border-0 bg-card shadow-sm">
          <CardHeader className="pb-4">
            <CardTitle className="font-display text-xl text-foreground">Earnings overview</CardTitle>
            <CardDescription>Revenue over the last seven days</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex items-end justify-between gap-2 border-b border-border pb-4 pt-8">
              {[44, 58, 48, 74, 62, 86, 68].map((height, index) => (
                <div key={index} className="h-40 flex-1 rounded-t-sm bg-brand-accent/5">
                  <div className="h-full rounded-t-sm bg-brand-accent" style={{ height: `${height}%`, marginTop: `${100 - height}%` }} />
                </div>
              ))}
            </div>
            <div className="mt-3 flex justify-between text-xs text-muted-foreground"><span>Mon</span><span>Sun</span></div>
            <div className="mt-6 flex items-center gap-2 text-sm text-brand-accent"><ArrowUpRight size={16} /><span>12.4% increase this week</span></div>
          </CardContent>
        </Card>
      </div>

      <Card className="border-0 bg-card shadow-sm">
        <CardHeader className="pb-4"><CardTitle className="font-display text-xl text-foreground">Upcoming bookings</CardTitle><CardDescription>Your next scheduled reservations</CardDescription></CardHeader>
        <CardContent className="space-y-2">
          {upcomingBookings.map((booking) => (
            <div key={`${booking.time}-${booking.court}`} className="grid gap-3 rounded-2xl border border-border bg-muted/20 p-3 sm:grid-cols-[80px_1fr_1fr_100px] sm:items-center">
              <span className="font-display text-lg font-bold text-foreground">{booking.time}</span>
              <div><p className="text-sm font-semibold text-foreground">{booking.court}</p><p className="text-xs text-muted-foreground">{booking.duration}</p></div>
              <p className="text-sm text-muted-foreground">{booking.customer}</p>
              <span className={`w-fit rounded-full px-2.5 py-1 text-[10px] font-semibold ${booking.status === 'Pending' ? 'bg-amber-100 text-amber-700' : 'bg-green-100 text-green-700'}`}>{booking.status}</span>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}