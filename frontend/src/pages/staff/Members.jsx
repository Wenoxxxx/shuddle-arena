import { UserPlus, UserRound, Users } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import StatCard from '../../components/dashboard/StatCard';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import StatusPill from '../../components/shared/StatusPill';
import SearchInput from '../../components/shared/SearchInput';
import DataTable from '../../components/shared/DataTable';

const members = [
  { name: 'Alyssa Morgan', contact: 'alyssa@example.com', bookings: 14, lastVisit: 'Sep 05, 2026', status: 'Active' },
  { name: 'Marco Reyes', contact: 'marco@example.com', bookings: 9, lastVisit: 'Sep 04, 2026', status: 'Active' },
  { name: 'Northside Smash Club', contact: 'hello@northside.test', bookings: 32, lastVisit: 'Sep 05, 2026', status: 'Active' },
  { name: 'Jamie Santos', contact: 'jamie@example.com', bookings: 6, lastVisit: 'Aug 29, 2026', status: 'Active' },
  { name: 'Dana Cruz', contact: 'dana@example.com', bookings: 3, lastVisit: 'Aug 18, 2026', status: 'Suspended' },
];

export default function MembersPage() {
  return (
    <Page>
      <PageHeader
        eyebrow="People"
        title="Members"
        description="Players and clubs who play at your facility."
        actions={<Button className="w-fit bg-brand-accent text-white hover:bg-[#094d12]"><UserPlus size={16} /> Add member</Button>}
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard title="Members today" value="86" icon={Users} trend="+14" trendLabel="from scheduled bookings" />
        <StatCard title="Total members" value="1,240" icon={UserRound} trend="+32" trendLabel="this month" />
        <StatCard title="New this week" value="18" icon={UserPlus} trendLabel="needs welcome" />
      </div>

      <Card className="border-0 bg-card shadow-sm">
        <CardHeader>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="font-display text-xl text-foreground">All members</CardTitle>
              <CardDescription>Contact details and play history.</CardDescription>
            </div>
            <SearchInput placeholder="Search members" />
          </div>
        </CardHeader>
        <CardContent>
          <DataTable headers={['Member', 'Bookings', 'Last visit', 'Status', { label: 'Actions', align: 'right' }]}>
            {members.map((member) => (
              <tr key={member.contact} className="border-b border-border/70 last:border-0">
                <td className="py-4">
                  <p className="font-semibold text-foreground">{member.name}</p>
                  <p className="text-xs text-muted-foreground">{member.contact}</p>
                </td>
                <td className="py-4 font-display text-base font-bold text-foreground">{member.bookings}</td>
                <td className="py-4 text-muted-foreground">{member.lastVisit}</td>
                <td className="py-4">
                  <StatusPill tone={member.status === 'Active' ? 'success' : 'danger'}>{member.status}</StatusPill>
                </td>
                <td className="py-4 text-right">
                  <Button variant="link" size="sm" className="h-auto p-0 text-brand-accent">View</Button>
                </td>
              </tr>
            ))}
          </DataTable>
        </CardContent>
      </Card>
    </Page>
  );
}
