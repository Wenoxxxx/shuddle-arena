import { UserPlus, Users } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/card';
import StatCard from '../../components/dashboard/StatCard';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import StatusPill from '../../components/shared/StatusPill';
import SearchInput from '../../components/shared/SearchInput';
import DataTable from '../../components/shared/DataTable';

const users = [
  { name: 'Juan dela Cruz', email: 'juan@example.com', role: 'Player', status: 'Active', joined: 'Sep 04, 2026' },
  { name: 'Maria Clara', email: 'maria@example.com', role: 'Court owner', status: 'Active', joined: 'Sep 03, 2026' },
  { name: 'Northside Smash Club', email: 'hello@northside.test', role: 'Organizer', status: 'Pending', joined: 'Sep 02, 2026' },
  { name: 'Marco Reyes', email: 'marco@example.com', role: 'Staff', status: 'Active', joined: 'Aug 30, 2026' },
];

export default function UsersPage() {
  return (
    <Page>
      <PageHeader
        eyebrow="Platform directory"
        title="Users"
        description="Manage accounts and access across Shuddle Arena."
        actions={<Button className="w-fit bg-brand-accent text-white hover:bg-[#094d12]"><UserPlus size={16} /> Invite user</Button>}
      />
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard title="Total users" value="52,489" icon={Users} trend="+12%" trendLabel="this month" />
        <StatCard title="Active today" value="8,204" icon={Users} trend="+6%" trendLabel="vs yesterday" />
        <StatCard title="Pending review" value="24" icon={Users} trendLabel="needs attention" />
      </div>
      <Card className="border-0 bg-card shadow-sm">
        <CardHeader>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <CardTitle className="font-display text-xl text-foreground">All users</CardTitle>
            <SearchInput placeholder="Search users" />
          </div>
        </CardHeader>
        <CardContent>
          <DataTable headers={['User', 'Role', 'Status', 'Joined']} minWidth={650}>
            {users.map((user) => (
              <tr key={user.email} className="border-b border-border/70 last:border-0">
                <td className="py-4">
                  <p className="font-semibold text-foreground">{user.name}</p>
                  <p className="text-xs text-muted-foreground">{user.email}</p>
                </td>
                <td className="py-4 text-muted-foreground">{user.role}</td>
                <td className="py-4">
                  <StatusPill tone={user.status === 'Active' ? 'success' : 'warning'}>{user.status}</StatusPill>
                </td>
                <td className="py-4 text-muted-foreground">{user.joined}</td>
              </tr>
            ))}
          </DataTable>
        </CardContent>
      </Card>
    </Page>
  );
}
