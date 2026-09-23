import { ClipboardList, Hourglass, UserCheck } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import StatCard from '../../components/dashboard/StatCard';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import StatusPill from '../../components/shared/StatusPill';
import SearchInput from '../../components/shared/SearchInput';
import DataTable from '../../components/shared/DataTable';
import FilterChips from '../../components/shared/FilterChips';

const registrations = [
  { team: 'Alyssa Morgan', tournament: 'Metro Open 2026', seed: 1, status: 'Confirmed', payment: 'Paid' },
  { team: 'Jamie Santos', tournament: 'Metro Open 2026', seed: 2, status: 'Confirmed', payment: 'Paid' },
  { team: 'Smash Duo (R. Diaz / L. Cruz)', tournament: 'Northside Doubles Cup', seed: 3, status: 'Confirmed', payment: 'Paid' },
  { team: 'Marco Reyes', tournament: 'Metro Open 2026', seed: null, status: 'Pending', payment: 'Unpaid' },
  { team: 'Junior Stars (Team of 4)', tournament: 'Junior Smash Series', seed: null, status: 'Waitlisted', payment: 'Unpaid' },
  { team: 'Dana Cruz', tournament: 'Metro Open 2026', seed: null, status: 'Withdrawn', payment: 'Refunded' },
];

const statusTones = { Pending: 'warning', Confirmed: 'success', Waitlisted: 'info', Withdrawn: 'neutral' };
const paymentTones = { Paid: 'success', Unpaid: 'danger', Refunded: 'neutral' };

export default function RegistrationsPage() {
  return (
    <Page>
      <PageHeader
        eyebrow="Entries"
        title="Registrations"
        description="Approve entries, assign seeds, and track payments."
        actions={<Button className="w-fit bg-brand-accent text-white hover:bg-[#094d12]"><ClipboardList size={16} /> Add entry</Button>}
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard title="Total entries" value="62" icon={ClipboardList} trend="+14" trendLabel="this week" />
        <StatCard title="Awaiting review" value="6" icon={Hourglass} trendLabel="needs attention" />
        <StatCard title="Confirmed" value="48" icon={UserCheck} trend="+9" trendLabel="vs yesterday" />
      </div>

      <Card className="border-0 bg-card shadow-sm">
        <CardHeader>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-2">
              <CardTitle className="font-display text-xl text-foreground">All registrations</CardTitle>
              <CardDescription>Every entry across your tournaments.</CardDescription>
            </div>
            <SearchInput placeholder="Search player or team" />
          </div>
          <FilterChips options={['All', 'Pending', 'Confirmed', 'Waitlisted', 'Withdrawn']} />
        </CardHeader>
        <CardContent>
          <DataTable headers={['Entry', 'Seed', 'Status', 'Payment', { label: 'Actions', align: 'right' }]}>
            {registrations.map((registration) => (
              <tr key={`${registration.team}-${registration.tournament}`} className="border-b border-border/70 last:border-0">
                <td className="py-4">
                  <p className="font-semibold text-foreground">{registration.team}</p>
                  <p className="text-xs text-muted-foreground">{registration.tournament}</p>
                </td>
                <td className="py-4 font-display text-base font-bold text-foreground">
                  {registration.seed ?? '—'}
                </td>
                <td className="py-4"><StatusPill tone={statusTones[registration.status]}>{registration.status}</StatusPill></td>
                <td className="py-4"><StatusPill tone={paymentTones[registration.payment]}>{registration.payment}</StatusPill></td>
                <td className="py-4 text-right">
                  <Button variant="link" size="sm" className="h-auto p-0 text-brand-accent">Confirm</Button>
                  <span className="mx-2 text-border">|</span>
                  <Button variant="link" size="sm" className="h-auto p-0 text-muted-foreground">Waitlist</Button>
                </td>
              </tr>
            ))}
          </DataTable>
        </CardContent>
      </Card>
    </Page>
  );
}
