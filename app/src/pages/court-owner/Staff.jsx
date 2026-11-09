import { ShieldCheck, UserPlus, Users } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import StatCard from '../../components/dashboard/StatCard';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import StatusPill from '../../components/shared/StatusPill';
import SearchInput from '../../components/shared/SearchInput';
import DataTable from '../../components/shared/DataTable';

const staff = [
  { name: 'Ramon Diaz', email: 'ramon@northside.test', permissions: ['Bookings', 'Check-ins'], status: 'Active', joined: 'Aug 12, 2026' },
  { name: 'Liza Fernando', email: 'liza@northside.test', permissions: ['Bookings', 'Reports', 'Issues'], status: 'Active', joined: 'Aug 20, 2026' },
  { name: 'Paolo Aquino', email: 'paolo@northside.test', permissions: ['Check-ins'], status: 'Invited', joined: 'Sep 02, 2026' },
  { name: 'Grace Lim', email: 'grace@northside.test', permissions: ['Refunds', 'Reports'], status: 'Inactive', joined: 'Jul 30, 2026' },
];

const statusTones = { Active: 'success', Invited: 'warning', Inactive: 'neutral' };

export default function StaffPage() {
  return (
    <Page>
      <PageHeader
        eyebrow="Facility"
        title="Staff"
        description="Invite team members and control what each role can access."
        actions={<Button className="w-fit bg-brand-accent text-white hover:bg-[#094d12]"><UserPlus size={16} /> Invite staff</Button>}
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard title="Total staff" value="4" icon={Users} trend="+1" trendLabel="this month" />
        <StatCard title="Active now" value="2" icon={ShieldCheck} trendLabel="on duty today" />
        <StatCard title="Pending invites" value="1" icon={UserPlus} trendLabel="needs attention" />
      </div>

      <Card className="border-0 bg-card shadow-sm">
        <CardHeader>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-2">
              <CardTitle className="font-display text-xl text-foreground">Team members</CardTitle>
              <CardDescription>Everyone with access to your facility operations.</CardDescription>
            </div>
            <SearchInput placeholder="Search staff" />
          </div>
        </CardHeader>
        <CardContent>
          <DataTable headers={['Member', 'Permissions', 'Status', 'Joined', { label: 'Actions', align: 'right' }]}>
            {staff.map((member) => (
              <tr key={member.email} className="border-b border-border/70 last:border-0">
                <td className="py-4">
                  <p className="font-semibold text-foreground">{member.name}</p>
                  <p className="text-xs text-muted-foreground">{member.email}</p>
                </td>
                <td className="py-4">
                  <div className="flex max-w-56 flex-wrap gap-1.5">
                    {member.permissions.map((permission) => (
                      <StatusPill key={permission} tone="brand">{permission}</StatusPill>
                    ))}
                  </div>
                </td>
                <td className="py-4"><StatusPill tone={statusTones[member.status]}>{member.status}</StatusPill></td>
                <td className="py-4 text-muted-foreground">{member.joined}</td>
                <td className="py-4 text-right">
                  <Button variant="link" size="sm" className="h-auto p-0 text-brand-accent">Edit</Button>
                  <span className="mx-2 text-border">|</span>
                  <Button variant="link" size="sm" className="h-auto p-0 text-destructive">Remove</Button>
                </td>
              </tr>
            ))}
          </DataTable>
        </CardContent>
      </Card>
    </Page>
  );
}
