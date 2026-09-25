import { CalendarDays, CircleCheck, Hourglass } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import StatCard from '../../components/dashboard/StatCard';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import StatusPill from '../../components/shared/StatusPill';

const bookings = [
  { when: 'Today · 18:00 – 19:00', court: 'Court 01 · Northside Smash Arena', amount: '₱450', status: 'Confirmed', payment: 'Paid' },
  { when: 'Sat · 09:00 – 10:00', court: 'Court 02 · Northside Smash Arena', amount: '₱450', status: 'Confirmed', payment: 'Paid' },
  { when: 'Mon · 17:00 – 19:00', court: 'Court A · Skyline Sports Hub', amount: '₱1,600', status: 'Pending', payment: 'Unpaid' },
  { when: 'Sep 02 · 10:00 – 11:00', court: 'Court 01 · Northside Smash Arena', amount: '₱450', status: 'Completed', payment: 'Paid' },
];

const cancellations = [
  { booking: 'Sun · 08:00 · Court 03', reason: 'Schedule conflict', amount: '₱450', status: 'Requested' },
  { booking: 'Aug 28 · 19:00 · Court 02', reason: 'Rain — outdoor overflow', amount: '₱450', status: 'Refunded' },
];

const statusTones = { Pending: 'warning', Confirmed: 'success', Completed: 'brand' };
const paymentTones = { Paid: 'success', Unpaid: 'danger' };

export default function MyBookingsPage() {
  return (
    <Page>
      <PageHeader
        eyebrow="Play"
        title="My Bookings"
        description="Upcoming sessions, payments, and cancellation requests."
        actions={<Button className="w-fit bg-brand-accent text-white hover:bg-[#094d12]"><CalendarDays size={16} /> Book a court</Button>}
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard title="Upcoming" value="3" icon={CalendarDays} trendLabel="next: today 18:00" />
        <StatCard title="Awaiting payment" value="1" icon={Hourglass} trendLabel="₱1,600 due" />
        <StatCard title="Completed" value="24" icon={CircleCheck} trend="+3" trendLabel="this month" />
      </div>

      <Card className="border-0 bg-card shadow-sm">
        <CardHeader>
          <CardTitle className="font-display text-xl text-foreground">Reservations</CardTitle>
          <CardDescription>Pay for pending bookings or request a cancellation.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {bookings.map((booking) => (
            <div key={`${booking.when}-${booking.court}`} className="flex flex-col gap-3 rounded-2xl border border-border bg-muted/20 p-4 sm:flex-row sm:items-center">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-foreground">{booking.when}</p>
                <p className="mt-0.5 truncate text-xs text-muted-foreground">{booking.court} · {booking.amount}</p>
              </div>
              <StatusPill tone={statusTones[booking.status]}>{booking.status}</StatusPill>
              <StatusPill tone={paymentTones[booking.payment]}>{booking.payment}</StatusPill>
              <div className="flex w-fit gap-3">
                {booking.payment === 'Unpaid' && (
                  <Button variant="link" size="sm" className="h-auto p-0 text-brand-accent">Pay now</Button>
                )}
                {booking.status !== 'Completed' && (
                  <Button variant="link" size="sm" className="h-auto p-0 text-red-600">Cancel</Button>
                )}
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card className="border-0 bg-card shadow-sm">
        <CardHeader>
          <CardTitle className="font-display text-xl text-foreground">Cancellation requests</CardTitle>
          <CardDescription>Track refund progress on cancelled bookings.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {cancellations.map((request) => (
            <div key={`${request.booking}-${request.reason}`} className="flex flex-col gap-2 rounded-2xl border border-border bg-muted/20 p-4 sm:flex-row sm:items-center">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-foreground">{request.booking}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">{request.reason} · {request.amount}</p>
              </div>
              <StatusPill tone={request.status === 'Refunded' ? 'success' : 'warning'}>{request.status}</StatusPill>
            </div>
          ))}
        </CardContent>
      </Card>
    </Page>
  );
}
