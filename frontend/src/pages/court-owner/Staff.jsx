import { Search, ShieldCheck, UserPlus, Users } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import StatCard from '../../components/dashboard/StatCard';

const staff = [
  { name: 'Ramon Diaz', email: 'ramon@northside.test', permissions: ['Bookings', 'Check-ins'], status: 'Active', joined: 'Aug 12, 2026' },
  { name: 'Liza Fernando', email: 'liza@northside.test', permissions: ['Bookings', 'Reports', 'Issues'], status: 'Active', joined: 'Aug 20, 2026' },
  { name: 'Paolo Aquino', email: 'paolo@northside.test', permissions: ['Check-ins'], status: 'Invited', joined: 'Sep 02, 2026' },
  { name: 'Grace Lim', email: 'grace@northside.test', permissions: ['Refunds', 'Reports'], status: 'Inactive', joined: 'Jul 30, 2026' },
];

const statusStyles = {
  Active: 'bg-green-100 text-green-700',
  Invited: 'bg-amber-100 text-amber-700',
  Inactive: 'bg-gray-200 text-gray-600',
};

export default function StaffPage() {
  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-brand-accent">Facility</p>
          <h1 className="mt-1 font-display text-3xl font-bold text-brand-text">Staff</h1>
          <p className="mt-2 text-sm text-muted-foreground">Invite team members and control what each role can access.</p>
        </div>
        <Button className="w-fit bg-brand-accent text-white hover:bg-[#094d12]">
          <UserPlus size={16} /> Invite staff
        </Button>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard title="Total staff" value="4" icon={Users} trend="+1" trendLabel="this month" />
        <StatCard title="Active now" value="2" icon={ShieldCheck} trendLabel="on duty today" />
        <StatCard title="Pending invites" value="1" icon={UserPlus} trendLabel="needs attention" />
      </div>

      <Card className="border-0 bg-card shadow-sm">
        <CardHeader>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="font-display text-xl text-foreground">Team members</CardTitle>
              <CardDescription>Everyone with access to your facility operations.</CardDescription>
            </div>
            <div className="relative w-full sm:w-72">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-brand-text-mute" size={16} />
              <input
                className="w-full rounded-full border border-border bg-muted/30 py-2 pl-9 pr-4 text-sm outline-none focus:border-brand-accent"
                placeholder="Search staff"
              />
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="border-b border-border text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="pb-3 font-medium">Member</th>
                  <th className="pb-3 font-medium">Permissions</th>
                  <th className="pb-3 font-medium">Status</th>
                  <th className="pb-3 font-medium">Joined</th>
                  <th className="pb-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {staff.map((member) => (
                  <tr key={member.email} className="border-b border-border/70 last:border-0">
                    <td className="py-4">
                      <p className="font-semibold text-foreground">{member.name}</p>
                      <p className="text-xs text-muted-foreground">{member.email}</p>
                    </td>
                    <td className="py-4">
                      <div className="flex max-w-56 flex-wrap gap-1.5">
                        {member.permissions.map((permission) => (
                          <span key={permission} className="rounded-full bg-brand-accent/10 px-2.5 py-1 text-[10px] font-semibold text-brand-accent">
                            {permission}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="py-4">
                      <span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${statusStyles[member.status]}`}>
                        {member.status}
                      </span>
                    </td>
                    <td className="py-4 text-muted-foreground">{member.joined}</td>
                    <td className="py-4 text-right">
                      <Button variant="link" size="sm" className="h-auto p-0 text-brand-accent">Edit</Button>
                      <span className="mx-2 text-border">|</span>
                      <Button variant="link" size="sm" className="h-auto p-0 text-red-600">Remove</Button>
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
