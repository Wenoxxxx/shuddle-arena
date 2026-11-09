import { UserPlus, UserRound, Users } from 'lucide-react';
import { useState } from 'react';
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

const initialRequests = [
  { id: 'req-1', player: 'Marco Reyes', contact: 'marco@example.com', message: 'I run the weekend Smash Club and want to organize a U-18 series.', date: 'Sep 13, 2026', status: 'Pending' },
  { id: 'req-2', player: 'Alex Rivera', contact: 'alex@example.com', message: 'Would like to co-run the Doubles Cup with Maria.', date: 'Sep 10, 2026', status: 'Approved' },
];

const requestTones = { Pending: 'warning', Approved: 'success', Rejected: 'danger' };

export default function MembersPage() {
  const [requests, setRequests] = useState(initialRequests);

  const reviewRequest = (id, approved) => {
    // TODO: backend API — update organizer_requests status + reviewedBy; on
    // approve, append tournament_organizer to the player account and notify them.
    setRequests((prev) =>
      prev.map((r) => (r.id === id ? { ...r, status: approved ? 'Approved' : 'Rejected' } : r)),
    );
  };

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
          <CardTitle className="font-display text-xl text-foreground">Organizer requests</CardTitle>
          <CardDescription>Players asking to be assigned as Main Tournament Organizer.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {requests.map((request) => (
            <div key={request.id} className="flex flex-col gap-3 rounded-2xl border border-border bg-muted/20 p-4 sm:flex-row sm:items-center">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-foreground">{request.player}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">{request.contact} · {request.date}</p>
                <p className="mt-1.5 text-sm text-muted-foreground">{request.message}</p>
              </div>
              <StatusPill tone={requestTones[request.status]}>{request.status}</StatusPill>
              {request.status === 'Pending' && (
                <div className="flex w-fit gap-3">
                  <Button variant="link" size="sm" onClick={() => reviewRequest(request.id, true)} className="h-auto p-0 text-brand-accent">Approve</Button>
                  <Button variant="link" size="sm" onClick={() => reviewRequest(request.id, false)} className="h-auto p-0 text-destructive">Reject</Button>
                </div>
              )}
            </div>
          ))}
        </CardContent>
      </Card>

      <Card className="border-0 bg-card shadow-sm">
        <CardHeader>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-2">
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
