import { ClipboardList, Hourglass, Search, UserCheck } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import StatCard from '../../components/dashboard/StatCard';

const filters = ['All', 'Pending', 'Confirmed', 'Waitlisted', 'Withdrawn'];

const registrations = [
  { team: 'Alyssa Morgan', tournament: 'Metro Open 2026', seed: 1, status: 'Confirmed', payment: 'Paid' },
  { team: 'Jamie Santos', tournament: 'Metro Open 2026', seed: 2, status: 'Confirmed', payment: 'Paid' },
  { team: 'Smash Duo (R. Diaz / L. Cruz)', tournament: 'Northside Doubles Cup', seed: 3, status: 'Confirmed', payment: 'Paid' },
  { team: 'Marco Reyes', tournament: 'Metro Open 2026', seed: null, status: 'Pending', payment: 'Unpaid' },
  { team: 'Junior Stars (Team of 4)', tournament: 'Junior Smash Series', seed: null, status: 'Waitlisted', payment: 'Unpaid' },
  { team: 'Dana Cruz', tournament: 'Metro Open 2026', seed: null, status: 'Withdrawn', payment: 'Refunded' },
];

const statusStyles = {
  Pending: 'bg-amber-100 text-amber-700',
  Confirmed: 'bg-green-100 text-green-700',
  Waitlisted: 'bg-blue-100 text-blue-700',
  Withdrawn: 'bg-gray-200 text-gray-600',
};

const paymentStyles = {
  Paid: 'bg-green-100 text-green-700',
  Unpaid: 'bg-red-100 text-red-700',
  Refunded: 'bg-gray-200 text-gray-600',
};

export default function RegistrationsPage() {
  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-brand-accent">Entries</p>
          <h1 className="mt-1 font-display text-3xl font-bold text-brand-text">Registrations</h1>
          <p className="mt-2 text-sm text-muted-foreground">Approve entries, assign seeds, and track payments.</p>
        </div>
        <Button className="w-fit bg-brand-accent text-white hover:bg-[#094d12]">
          <ClipboardList size={16} /> Add entry
        </Button>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard title="Total entries" value="62" icon={ClipboardList} trend="+14" trendLabel="this week" />
        <StatCard title="Awaiting review" value="6" icon={Hourglass} trendLabel="needs attention" />
        <StatCard title="Confirmed" value="48" icon={UserCheck} trend="+9" trendLabel="vs yesterday" />
      </div>

      <Card className="border-0 bg-card shadow-sm">
        <CardHeader>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="font-display text-xl text-foreground">All registrations</CardTitle>
              <CardDescription>Every entry across your tournaments.</CardDescription>
            </div>
            <div className="relative w-full sm:w-72">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-brand-text-mute" size={16} />
              <input
                className="w-full rounded-full border border-border bg-muted/30 py-2 pl-9 pr-4 text-sm outline-none focus:border-brand-accent"
                placeholder="Search player or team"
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
                  <th className="pb-3 font-medium">Entry</th>
                  <th className="pb-3 font-medium">Seed</th>
                  <th className="pb-3 font-medium">Status</th>
                  <th className="pb-3 font-medium">Payment</th>
                  <th className="pb-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {registrations.map((registration) => (
                  <tr key={`${registration.team}-${registration.tournament}`} className="border-b border-border/70 last:border-0">
                    <td className="py-4">
                      <p className="font-semibold text-foreground">{registration.team}</p>
                      <p className="text-xs text-muted-foreground">{registration.tournament}</p>
                    </td>
                    <td className="py-4 font-display text-base font-bold text-foreground">
                      {registration.seed ?? '—'}
                    </td>
                    <td className="py-4">
                      <span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${statusStyles[registration.status]}`}>
                        {registration.status}
                      </span>
                    </td>
                    <td className="py-4">
                      <span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${paymentStyles[registration.payment]}`}>
                        {registration.payment}
                      </span>
                    </td>
                    <td className="py-4 text-right">
                      <Button variant="link" size="sm" className="h-auto p-0 text-brand-accent">Confirm</Button>
                      <span className="mx-2 text-border">|</span>
                      <Button variant="link" size="sm" className="h-auto p-0 text-muted-foreground">Waitlist</Button>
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
