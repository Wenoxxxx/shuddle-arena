import { Search, UserPlus, UserRound, Users } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import StatCard from '../../components/dashboard/StatCard';

const members = [
  { name: 'Alyssa Morgan', contact: 'alyssa@example.com', bookings: 14, lastVisit: 'Sep 05, 2026', status: 'Active' },
  { name: 'Marco Reyes', contact: 'marco@example.com', bookings: 9, lastVisit: 'Sep 04, 2026', status: 'Active' },
  { name: 'Northside Smash Club', contact: 'hello@northside.test', bookings: 32, lastVisit: 'Sep 05, 2026', status: 'Active' },
  { name: 'Jamie Santos', contact: 'jamie@example.com', bookings: 6, lastVisit: 'Aug 29, 2026', status: 'Active' },
  { name: 'Dana Cruz', contact: 'dana@example.com', bookings: 3, lastVisit: 'Aug 18, 2026', status: 'Suspended' },
];

const statusStyles = {
  Active: 'bg-green-100 text-green-700',
  Suspended: 'bg-red-100 text-red-700',
};

export default function MembersPage() {
  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-brand-accent">People</p>
          <h1 className="mt-1 font-display text-3xl font-bold text-brand-text">Members</h1>
          <p className="mt-2 text-sm text-muted-foreground">Players and clubs who play at your facility.</p>
        </div>
        <Button className="w-fit bg-brand-accent text-white hover:bg-[#094d12]">
          <UserPlus size={16} /> Add member
        </Button>
      </div>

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
            <div className="relative w-full sm:w-72">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-brand-text-mute" size={16} />
              <input
                className="w-full rounded-full border border-border bg-muted/30 py-2 pl-9 pr-4 text-sm outline-none focus:border-brand-accent"
                placeholder="Search members"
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
                  <th className="pb-3 font-medium">Bookings</th>
                  <th className="pb-3 font-medium">Last visit</th>
                  <th className="pb-3 font-medium">Status</th>
                  <th className="pb-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {members.map((member) => (
                  <tr key={member.contact} className="border-b border-border/70 last:border-0">
                    <td className="py-4">
                      <p className="font-semibold text-foreground">{member.name}</p>
                      <p className="text-xs text-muted-foreground">{member.contact}</p>
                    </td>
                    <td className="py-4 font-display text-base font-bold text-foreground">{member.bookings}</td>
                    <td className="py-4 text-muted-foreground">{member.lastVisit}</td>
                    <td className="py-4">
                      <span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${statusStyles[member.status]}`}>
                        {member.status}
                      </span>
                    </td>
                    <td className="py-4 text-right">
                      <Button variant="link" size="sm" className="h-auto p-0 text-brand-accent">View</Button>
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
