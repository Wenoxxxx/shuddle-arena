import { CalendarDays, DollarSign, Trophy, Users } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import StatCard from '../../components/dashboard/StatCard';

const liveTournaments = [
  { name: 'Metro Open 2026', stage: 'Semifinals · Court 03', entries: '32 entries', status: 'In progress' },
  { name: 'Northside Doubles Cup', stage: 'Registration closes Sep 10', entries: '18 / 24 teams', status: 'Registration open' },
  { name: 'Junior Smash Series', stage: 'Starts Sep 20', entries: '12 entries', status: 'Published' },
];

const upcomingMatches = [
  { time: '10:00', round: 'Semifinal 1', match: 'A. Morgan vs J. Santos', court: 'Court 03', status: 'Scheduled' },
  { time: '11:30', round: 'Semifinal 2', match: 'M. Reyes vs D. Cruz', court: 'Court 03', status: 'Scheduled' },
  { time: '14:00', round: 'Final', match: 'TBD', court: 'Court 01', status: 'Scheduled' },
];

export default function Dashboard() {
  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-brand-accent">Tournament office</p>
          <h1 className="mt-1 font-display text-2xl font-bold text-brand-text">Good morning, Organizer</h1>
          <p className="mt-2 text-sm text-muted-foreground">Everything running across your tournaments today.</p>
        </div>
        <Button size="sm" className="h-9 rounded-full bg-brand-accent px-4 text-sm font-medium text-white shadow-sm hover:bg-[#094d12]">
          Create tournament
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard title="Active tournaments" value="3" icon={Trophy} trend="+1" trendLabel="this season" />
        <StatCard title="Total registrations" value="62" icon={Users} trend="+14" trendLabel="this week" />
        <StatCard title="Matches today" value="5" icon={CalendarDays} trend="2 live" trendLabel="across 2 courts" />
        <StatCard title="Registration revenue" value="₱48,600" icon={DollarSign} trend="+18%" trendLabel="vs last event" />
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.2fr_0.8fr]">
        <Card className="border-0 bg-card shadow-sm">
          <CardHeader className="pb-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <CardTitle className="font-display text-xl text-foreground">My tournaments</CardTitle>
                <CardDescription>Where each event stands right now</CardDescription>
              </div>
              <Button variant="link" size="sm" className="h-auto p-0 text-brand-accent">View all</Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {liveTournaments.map((tournament) => (
              <div key={tournament.name} className="flex items-center gap-3 rounded-2xl border border-border bg-muted/20 p-4">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-accent/10 text-brand-accent">
                  <Trophy size={18} />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-foreground">{tournament.name}</p>
                  <p className="truncate text-xs text-muted-foreground">{tournament.stage} · {tournament.entries}</p>
                </div>
                <span className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-semibold ${tournament.status === 'In progress' ? 'bg-green-100 text-green-700' : 'bg-blue-100 text-blue-700'}`}>
                  {tournament.status}
                </span>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card className="border-0 bg-card shadow-sm">
          <CardHeader className="pb-4">
            <CardTitle className="font-display text-xl text-foreground">Today&apos;s matches</CardTitle>
            <CardDescription>Metro Open 2026 · semifinals day</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {upcomingMatches.map((match) => (
              <div key={`${match.time}-${match.round}`} className="grid gap-1 rounded-2xl border border-border bg-muted/20 p-3 sm:grid-cols-[56px_1fr_auto] sm:items-center sm:gap-3">
                <span className="font-display text-base font-bold text-foreground">{match.time}</span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-foreground">{match.match}</p>
                  <p className="text-xs text-muted-foreground">{match.round} · {match.court}</p>
                </div>
                <span className="w-fit rounded-full bg-muted px-2.5 py-1 text-[10px] font-semibold text-muted-foreground">{match.status}</span>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
