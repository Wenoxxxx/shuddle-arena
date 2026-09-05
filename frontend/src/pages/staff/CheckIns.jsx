import { CircleCheck, Search, TicketX, UserCheck } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import StatCard from '../../components/dashboard/StatCard';

const queue = [
  { time: '09:00', player: 'Alyssa Morgan', court: 'Court 01', booking: '1 hour', status: 'Checked in', payment: 'Paid' },
  { time: '09:30', player: 'Northside Smash Club', court: 'Court 03', booking: '2 hours', status: 'Expected', payment: 'Paid' },
  { time: '10:00', player: 'Marco Reyes', court: 'Court 02', booking: '1 hour', status: 'Expected', payment: 'Unpaid' },
  { time: '10:30', player: 'Jamie Santos', court: 'Court 01', booking: '1 hour', status: 'Expected', payment: 'Paid' },
  { time: '11:00', player: 'Dana Cruz', court: 'Court 04', booking: '2 hours', status: 'No-show', payment: 'Pending' },
];

const refunds = [
  { booking: 'Court 02 · 14:00', player: 'Marco Reyes', amount: '₱450', reason: 'Player requested cancellation', status: 'Pending' },
  { booking: 'Court 04 · 18:00', player: 'Paolo Aquino', amount: '₱2,400', reason: 'Court maintenance conflict', status: 'Approved' },
  { booking: 'Court 01 · 08:00', player: 'Grace Lim', amount: '₱450', reason: 'Duplicate booking', status: 'Processed' },
];

const statusStyles = {
  Expected: 'bg-amber-100 text-amber-700',
  'Checked in': 'bg-green-100 text-green-700',
  Completed: 'bg-green-100 text-green-700',
  'No-show': 'bg-gray-200 text-gray-600',
};

const paymentStyles = {
  Paid: 'bg-green-100 text-green-700',
  Unpaid: 'bg-red-100 text-red-700',
  Pending: 'bg-amber-100 text-amber-700',
};

const refundStyles = {
  Pending: 'bg-amber-100 text-amber-700',
  Approved: 'bg-blue-100 text-blue-700',
  Rejected: 'bg-red-100 text-red-700',
  Processed: 'bg-green-100 text-green-700',
};

export default function CheckInsPage() {
  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-brand-accent">Operations</p>
          <h1 className="mt-1 font-display text-3xl font-bold text-brand-text">Check-ins</h1>
          <p className="mt-2 text-sm text-muted-foreground">Move arriving players onto court and close out finished sessions.</p>
        </div>
        <Button className="w-fit bg-brand-accent text-white hover:bg-[#094d12]">
          <UserCheck size={16} /> New check-in
        </Button>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard title="Expected arrivals" value="18" icon={UserCheck} trend="+4" trendLabel="this morning" />
        <StatCard title="Checked in" value="11" icon={CircleCheck} trend="+9%" trendLabel="vs yesterday" />
        <StatCard title="No-shows" value="2" icon={TicketX} trendLabel="needs follow-up" />
      </div>

      <Card className="border-0 bg-card shadow-sm">
        <CardHeader>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="font-display text-xl text-foreground">Arrival queue</CardTitle>
              <CardDescription>Players arriving today, in order.</CardDescription>
            </div>
            <div className="relative w-full sm:w-72">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-brand-text-mute" size={16} />
              <input
                className="w-full rounded-full border border-border bg-muted/30 py-2 pl-9 pr-4 text-sm outline-none focus:border-brand-accent"
                placeholder="Search player or court"
              />
            </div>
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
                {queue.map((row) => (
                  <tr key={`${row.time}-${row.player}`} className="border-b border-border/70 last:border-0">
                    <td className="py-4">
                      <p className="font-display text-base font-bold text-foreground">{row.time}</p>
                      <p className="text-xs text-muted-foreground">{row.booking}</p>
                    </td>
                    <td className="py-4 font-medium text-foreground">{row.player}</td>
                    <td className="py-4 text-muted-foreground">{row.court}</td>
                    <td className="py-4">
                      <span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${statusStyles[row.status]}`}>
                        {row.status}
                      </span>
                    </td>
                    <td className="py-4">
                      <span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${paymentStyles[row.payment]}`}>
                        {row.payment}
                      </span>
                    </td>
                    <td className="py-4 text-right">
                      <Button variant="link" size="sm" className="h-auto p-0 text-brand-accent">Check in</Button>
                      <span className="mx-2 text-border">|</span>
                      <Button variant="link" size="sm" className="h-auto p-0 text-muted-foreground">Check out</Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <Card className="border-0 bg-card shadow-sm">
        <CardHeader>
          <CardTitle className="font-display text-xl text-foreground">Cancellations & refunds</CardTitle>
          <CardDescription>Review requests and process approved refunds.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {refunds.map((refund) => (
            <div key={`${refund.booking}-${refund.player}`} className="flex flex-col gap-3 rounded-2xl border border-border bg-muted/20 p-4 sm:flex-row sm:items-center">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-foreground">{refund.booking} · {refund.player}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">{refund.reason} · {refund.amount}</p>
              </div>
              <span className={`w-fit rounded-full px-2.5 py-1 text-[10px] font-semibold ${refundStyles[refund.status]}`}>
                {refund.status}
              </span>
              <div className="flex w-fit gap-3">
                <Button variant="link" size="sm" className="h-auto p-0 text-brand-accent">Approve</Button>
                <Button variant="link" size="sm" className="h-auto p-0 text-red-600">Reject</Button>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
