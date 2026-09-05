import { CalendarDays, Plus, Trophy, Users } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import StatCard from '../../components/dashboard/StatCard';

const tournaments = [
  { name: 'Metro Open 2026', format: 'Singles', category: 'Open', status: 'In progress', dates: 'Sep 01 – Sep 12', entries: '32 / 32', fee: '₱750' },
  { name: 'Northside Doubles Cup', format: 'Doubles', category: 'Intermediate', status: 'Registration open', dates: 'Sep 15 – Sep 18', entries: '18 / 24', fee: '₱1,200' },
  { name: 'Junior Smash Series', format: 'Singles', category: 'U-18', status: 'Published', dates: 'Sep 20 – Sep 22', entries: '12 / 32', fee: '₱500' },
  { name: 'Summer Team Clash', format: 'Team', category: 'Corporate', status: 'Completed', dates: 'Aug 10 – Aug 12', entries: '8 / 8', fee: '₱5,000' },
  { name: 'Holiday Masters', format: 'Singles', category: 'Open', status: 'Draft', dates: 'Dec 18 – Dec 20', entries: '0 / 32', fee: '₱750' },
];

const statusStyles = {
  Draft: 'bg-gray-200 text-gray-600',
  Published: 'bg-blue-100 text-blue-700',
  'Registration open': 'bg-amber-100 text-amber-700',
  'In progress': 'bg-green-100 text-green-700',
  Completed: 'bg-brand-accent/10 text-brand-accent',
  Cancelled: 'bg-red-100 text-red-700',
};

export default function TournamentsPage() {
  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-brand-accent">Events</p>
          <h1 className="mt-1 font-display text-3xl font-bold text-brand-text">Tournaments</h1>
          <p className="mt-2 text-sm text-muted-foreground">Create events and follow each one from draft to finals.</p>
        </div>
        <Button className="w-fit bg-brand-accent text-white hover:bg-[#094d12]">
          <Plus size={16} /> Create tournament
        </Button>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard title="Total tournaments" value="5" icon={Trophy} trend="+2" trendLabel="this season" />
        <StatCard title="Live right now" value="1" icon={Trophy} trendLabel="Metro Open 2026" />
        <StatCard title="Open registrations" value="30" icon={Users} trendLabel="seats still available" />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {tournaments.map((tournament) => (
          <Card key={tournament.name} className="border-0 bg-card shadow-sm">
            <CardHeader className="pb-2">
              <div className="flex items-start justify-between gap-3">
                <CardTitle className="font-display text-lg text-foreground">{tournament.name}</CardTitle>
                <span className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-semibold ${statusStyles[tournament.status]}`}>
                  {tournament.status}
                </span>
              </div>
              <CardDescription>
                {tournament.format} · {tournament.category}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <CalendarDays size={15} /> {tournament.dates}
              </p>
              <div className="flex items-center justify-between border-t border-border pt-3 text-sm">
                <span className="text-muted-foreground">{tournament.entries} entries · {tournament.fee}</span>
                <Button variant="link" size="sm" className="h-auto p-0 text-brand-accent">Manage</Button>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
