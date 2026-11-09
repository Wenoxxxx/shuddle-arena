import { CircleCheck, TicketX, UserCheck } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import StatCard from '../../components/dashboard/StatCard';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import StatusPill from '../../components/shared/StatusPill';
import SearchInput from '../../components/shared/SearchInput';
import DataTable from '../../components/shared/DataTable';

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

const statusTones = { Expected: 'warning', 'Checked in': 'success', Completed: 'success', 'No-show': 'neutral' };
const paymentTones = { Paid: 'success', Unpaid: 'danger', Pending: 'warning' };
const refundTones = { Pending: 'warning', Approved: 'info', Rejected: 'danger', Processed: 'success' };

export default function CheckInsPage() {
  return (
    <Page>
      <PageHeader
        eyebrow="Operations"
        title="Check-ins"
        description="Move arriving players onto court and close out finished sessions."
        actions={<Button className="w-fit bg-brand-accent text-white hover:bg-[#094d12]"><UserCheck size={16} /> New check-in</Button>}
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard title="Expected arrivals" value="18" icon={UserCheck} trend="+4" trendLabel="this morning" />
        <StatCard title="Checked in" value="11" icon={CircleCheck} trend="+9%" trendLabel="vs yesterday" />
        <StatCard title="No-shows" value="2" icon={TicketX} trendLabel="needs follow-up" />
      </div>

      <Card className="border-0 bg-card shadow-sm">
        <CardHeader>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-2">
              <CardTitle className="font-display text-xl text-foreground">Arrival queue</CardTitle>
              <CardDescription>Players arriving today, in order.</CardDescription>
            </div>
            <SearchInput placeholder="Search player or court" />
          </div>
        </CardHeader>
        <CardContent>
          <DataTable headers={['Time', 'Player', 'Court', 'Status', 'Payment', { label: 'Actions', align: 'right' }]}>
            {queue.map((row) => (
              <tr key={`${row.time}-${row.player}`} className="border-b border-border/70 last:border-0">
                <td className="py-4">
                  <p className="font-display text-base font-bold text-foreground">{row.time}</p>
                  <p className="text-xs text-muted-foreground">{row.booking}</p>
                </td>
                <td className="py-4 font-medium text-foreground">{row.player}</td>
                <td className="py-4 text-muted-foreground">{row.court}</td>
                <td className="py-4"><StatusPill tone={statusTones[row.status]}>{row.status}</StatusPill></td>
                <td className="py-4"><StatusPill tone={paymentTones[row.payment]}>{row.payment}</StatusPill></td>
                <td className="py-4 text-right">
                  <Button variant="link" size="sm" className="h-auto p-0 text-brand-accent">Check in</Button>
                  <span className="mx-2 text-border">|</span>
                  <Button variant="link" size="sm" className="h-auto p-0 text-muted-foreground">Check out</Button>
                </td>
              </tr>
            ))}
          </DataTable>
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
              <StatusPill tone={refundTones[refund.status]}>{refund.status}</StatusPill>
              <div className="flex w-fit gap-3">
                <Button variant="link" size="sm" className="h-auto p-0 text-brand-accent">Approve</Button>
                <Button variant="link" size="sm" className="h-auto p-0 text-destructive">Reject</Button>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
    </Page>
  );
}
