import { CalendarDays, CircleCheck, Hourglass, Search } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import StatCard from '../../components/dashboard/StatCard';

const filters = ['All', 'Pending', 'Confirmed', 'Checked in', 'Completed', 'Cancelled'];

const bookings = [
  { time: '09:00 – 10:00', player: 'Alyssa Morgan', court: 'Court 01', duration: '1 hour', status: 'Confirmed', payment: 'Paid' },
  { time: '10:00 – 12:00', player: 'Northside Smash Club', court: 'Court 03', duration: '2 hours', status: 'Confirmed', payment: 'Paid' },
  { time: '14:00 – 15:00', player: 'Marco Reyes', court: 'Court 02', duration: '1 hour', status: 'Pending', payment: 'Unpaid' },
  { time: '15:30 – 16:30', player: 'Jamie Santos', court: 'Court 01', duration: '1 hour', status: 'Checked in', payment: 'Paid' },
  { time: '18:00 – 20:00', player: 'Paolo Aquino', court: 'Court 04', duration: '2 hours', status: 'Cancelled', payment: 'Refunded' },
];

const statusStyles = {
  Pending: 'bg-amber-100 text-amber-700',
  Confirmed: 'bg-green-100 text-green-700',
  'Checked in': 'bg-blue-100 text-blue-700',
  Completed: 'bg-green-100 text-green-700',
  Cancelled: 'bg-gray-200 text-gray-600',
};

const paymentStyles = {
  Paid: 'bg-green-100 text-green-700',
  Unpaid: 'bg-red-100 text-red-700',
  Pending: 'bg-amber-100 text-amber-700',
  Refunded: 'bg-gray-200 text-gray-600',
};

export default function BookingsPage() {
  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-brand-accent">Operations</p>
          <h1 className="mt-1 font-display text-3xl font-bold text-brand-text">Bookings</h1>
          <p className="mt-2 text-sm text-muted-foreground">Review reservations and confirm upcoming play.</p>
        </div>
        <Button className="w-fit bg-brand-accent text-white hover:bg-[#094d12]">
          <CalendarDays size={16} /> New booking
        </Button>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard title="Today's bookings" value="24" icon={CalendarDays} trend="+8%" trendLabel="vs last week" />
        <StatCard title="Pending confirmation" value="5" icon={Hourglass} trendLabel="needs attention" />
        <StatCard title="Checked in today" value="11" icon={CircleCheck} trend="+3" trendLabel="vs yesterday" />
      </div>

      <Card className="border-0 bg-card shadow-sm">
        <CardHeader>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="font-display text-xl text-foreground">All bookings</CardTitle>
              <CardDescription>Reservations across your courts.</CardDescription>
            </div>
            <div className="relative w-full sm:w-72">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-brand-text-mute" size={16} />
              <input
                className="w-full rounded-full border border-border bg-muted/30 py-2 pl-9 pr-4 text-sm outline-none focus:border-brand-accent"
                placeholder="Search player or court"
              />
            </div>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            {filters.map((filter, index) => (
              <span
                key={filter}
                className={`cursor-pointer rounded-full px-3 py-1.5 text-xs font-semibold ${
                  index === 0 ? 'bg-brand-accent text-white' : 'bg-muted text-muted-foreground hover:bg-muted/70'
                }`}
              >
                {filter}
              </span>
            ))}
          </div>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="border-b border-border text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="pb-3 font-medium">Time</th>
                  <th className="pb-3 font-medium">Player</th>
                  <th className="pb-3 font-medium">Court</th>
                  <th className="pb-3 font-medium">Status</th>
                  <th className="pb-3 font-medium">Payment</th>
                  <th className="pb-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {bookings.map((booking) => (
                  <tr key={`${booking.time}-${booking.court}`} className="border-b border-border/70 last:border-0">
                    <td className="py-4">
                      <p className="font-semibold text-foreground">{booking.time}</p>
                      <p className="text-xs text-muted-foreground">{booking.duration}</p>
                    </td>
                    <td className="py-4 text-muted-foreground">{booking.player}</td>
                    <td className="py-4 text-muted-foreground">{booking.court}</td>
                    <td className="py-4">
                      <span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${statusStyles[booking.status]}`}>
                        {booking.status}
                      </span>
                    </td>
                    <td className="py-4">
                      <span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${paymentStyles[booking.payment]}`}>
                        {booking.payment}
                      </span>
                    </td>
                    <td className="py-4 text-right">
                      <Button variant="link" size="sm" className="h-auto p-0 text-brand-accent">Confirm</Button>
                      <span className="mx-2 text-border">|</span>
                      <Button variant="link" size="sm" className="h-auto p-0 text-red-600">Cancel</Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
