import { CalendarDays, CircleCheck, Hourglass } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import StatCard from '../../components/dashboard/StatCard';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import StatusPill from '../../components/shared/StatusPill';
import SearchInput from '../../components/shared/SearchInput';
import DataTable from '../../components/shared/DataTable';
import FilterChips from '../../components/shared/FilterChips';

const bookings = [
  { time: '09:00 – 10:00', player: 'Alyssa Morgan', court: 'Court 01', duration: '1 hour', status: 'Confirmed', payment: 'Paid' },
  { time: '10:00 – 12:00', player: 'Northside Smash Club', court: 'Court 03', duration: '2 hours', status: 'Confirmed', payment: 'Paid' },
  { time: '14:00 – 15:00', player: 'Marco Reyes', court: 'Court 02', duration: '1 hour', status: 'Pending', payment: 'Unpaid' },
  { time: '15:30 – 16:30', player: 'Jamie Santos', court: 'Court 01', duration: '1 hour', status: 'Checked in', payment: 'Paid' },
  { time: '18:00 – 20:00', player: 'Paolo Aquino', court: 'Court 04', duration: '2 hours', status: 'Cancelled', payment: 'Refunded' },
];

const statusTones = { Pending: 'warning', Confirmed: 'success', 'Checked in': 'info', Completed: 'success', Cancelled: 'neutral' };
const paymentTones = { Paid: 'success', Unpaid: 'danger', Pending: 'warning', Refunded: 'neutral' };

export default function BookingsPage() {
  return (
    <Page>
      <PageHeader
        eyebrow="Operations"
        title="Bookings"
        description="Review reservations and confirm upcoming play."
        actions={<Button className="w-fit bg-brand-accent text-white hover:bg-[#094d12]"><CalendarDays size={16} /> New booking</Button>}
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard title="Today's bookings" value="24" icon={CalendarDays} trend="+8%" trendLabel="vs last week" />
        <StatCard title="Pending confirmation" value="5" icon={Hourglass} trendLabel="needs attention" />
        <StatCard title="Checked in today" value="11" icon={CircleCheck} trend="+3" trendLabel="vs yesterday" />
      </div>

      <Card className="border-0 bg-card shadow-sm">
        <CardHeader>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-2">
              <CardTitle className="font-display text-xl text-foreground">All bookings</CardTitle>
              <CardDescription>Reservations across your courts.</CardDescription>
            </div>
            <SearchInput placeholder="Search player or court" />
          </div>
          <FilterChips options={['All', 'Pending', 'Confirmed', 'Checked in', 'Completed', 'Cancelled']} />
        </CardHeader>
        <CardContent>
          <DataTable headers={['Time', 'Player', 'Court', 'Status', 'Payment', { label: 'Actions', align: 'right' }]}>
            {bookings.map((booking) => (
              <tr key={`${booking.time}-${booking.court}`} className="border-b border-border/70 last:border-0">
                <td className="py-4">
                  <p className="font-semibold text-foreground">{booking.time}</p>
                  <p className="text-xs text-muted-foreground">{booking.duration}</p>
                </td>
                <td className="py-4 text-muted-foreground">{booking.player}</td>
                <td className="py-4 text-muted-foreground">{booking.court}</td>
                <td className="py-4"><StatusPill tone={statusTones[booking.status]}>{booking.status}</StatusPill></td>
                <td className="py-4"><StatusPill tone={paymentTones[booking.payment]}>{booking.payment}</StatusPill></td>
                <td className="py-4 text-right">
                  <Button variant="link" size="sm" className="h-auto p-0 text-brand-accent">Confirm</Button>
                  <span className="mx-2 text-border">|</span>
                  <Button variant="link" size="sm" className="h-auto p-0 text-destructive">Cancel</Button>
                </td>
              </tr>
            ))}
          </DataTable>
        </CardContent>
      </Card>
    </Page>
  );
}
