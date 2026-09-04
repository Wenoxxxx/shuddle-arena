import { Search, UserPlus, Users } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/card';
import StatCard from '../../components/dashboard/StatCard';

const users = [
  { name: 'Juan dela Cruz', email: 'juan@example.com', role: 'Player', status: 'Active', joined: 'Sep 04, 2026' },
  { name: 'Maria Clara', email: 'maria@example.com', role: 'Court owner', status: 'Active', joined: 'Sep 03, 2026' },
  { name: 'Northside Smash Club', email: 'hello@northside.test', role: 'Organizer', status: 'Pending', joined: 'Sep 02, 2026' },
  { name: 'Marco Reyes', email: 'marco@example.com', role: 'Staff', status: 'Active', joined: 'Aug 30, 2026' },
];

export default function UsersPage() {
  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <PageHeader eyebrow="Platform directory" title="Users" description="Manage accounts and access across Shuddle Arena." action="Invite user" />
      <div className="grid gap-4 sm:grid-cols-3"><StatCard title="Total users" value="52,489" icon={Users} trend="+12%" trendLabel="this month" /><StatCard title="Active today" value="8,204" icon={Users} trend="+6%" trendLabel="vs yesterday" /><StatCard title="Pending review" value="24" icon={Users} trendLabel="needs attention" /></div>
      <Card className="border-0 bg-card shadow-sm"><CardHeader><div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"><CardTitle className="font-display text-xl text-foreground">All users</CardTitle><div className="relative w-full sm:w-72"><Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-brand-text-mute" size={16} /><input className="w-full rounded-full border border-border bg-muted/30 py-2 pl-9 pr-4 text-sm outline-none focus:border-brand-accent" placeholder="Search users" /></div></div></CardHeader><CardContent><div className="overflow-x-auto"><table className="w-full min-w-[650px] text-left text-sm"><thead className="border-b border-border text-xs uppercase tracking-wide text-muted-foreground"><tr><th className="pb-3 font-medium">User</th><th className="pb-3 font-medium">Role</th><th className="pb-3 font-medium">Status</th><th className="pb-3 font-medium">Joined</th></tr></thead><tbody>{users.map((user) => <tr key={user.email} className="border-b border-border/70 last:border-0"><td className="py-4"><p className="font-semibold text-foreground">{user.name}</p><p className="text-xs text-muted-foreground">{user.email}</p></td><td className="py-4 text-muted-foreground">{user.role}</td><td className="py-4"><span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${user.status === 'Active' ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-700'}`}>{user.status}</span></td><td className="py-4 text-muted-foreground">{user.joined}</td></tr>)}</tbody></table></div></CardContent></Card>
    </div>
  );
}

function PageHeader({ eyebrow, title, description, action }) {
  return <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between"><div><p className="text-xs font-semibold uppercase tracking-[0.2em] text-brand-accent">{eyebrow}</p><h1 className="mt-1 font-display text-3xl font-bold text-brand-text">{title}</h1><p className="mt-2 text-sm text-muted-foreground">{description}</p></div><Button className="w-fit bg-brand-accent text-white hover:bg-[#094d12]"><UserPlus size={16} /> {action}</Button></div>;
}