import { CalendarDays, Plus, Trophy, Users } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/card';
import StatCard from '../../components/dashboard/StatCard';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import StatusPill from '../../components/shared/StatusPill';

const tournaments = [
  { name: 'Summer Cup 2026', organizer: 'Shuddle Events', date: 'Sep 12–14, 2026', players: '128 players', status: 'Published' },
  { name: 'Metro Doubles League', organizer: 'Northside Smash Club', date: 'Sep 20–27, 2026', players: '64 players', status: 'Registration open' },
  { name: 'Rising Stars Junior Open', organizer: 'Arena Youth', date: 'Oct 03, 2026', players: '32 players', status: 'Draft' },
];

const statusTones = { Published: 'info', 'Registration open': 'warning', Draft: 'neutral' };

export default function TournamentsPage() {
  return (
    <Page>
      <PageHeader
        eyebrow="Competition hub"
        title="Tournaments"
        description="Keep competition listings healthy and visible."
        actions={<Button className="w-fit bg-brand-accent text-white hover:bg-[#094d12]"><Plus size={16} /> Create tournament</Button>}
      />
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard title="Active tournaments" value="45" icon={Trophy} trend="+2" trendLabel="this week" />
        <StatCard title="Registered players" value="3,842" icon={Users} trend="+18%" trendLabel="this month" />
        <StatCard title="Upcoming events" value="12" icon={CalendarDays} trendLabel="next 30 days" />
      </div>
      <Card className="border-0 bg-card shadow-sm">
        <CardHeader>
          <CardTitle className="font-display text-xl text-foreground">Tournament calendar</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {tournaments.map((tournament) => (
            <div key={tournament.name} className="flex flex-col gap-3 rounded-2xl border border-border bg-muted/20 p-4 sm:flex-row sm:items-center">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-accent/10 text-brand-accent">
                <Trophy size={20} />
              </div>
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-foreground">{tournament.name}</p>
                <p className="text-xs text-muted-foreground">{tournament.organizer} · {tournament.date}</p>
              </div>
              <span className="text-sm text-muted-foreground">{tournament.players}</span>
              <StatusPill tone={statusTones[tournament.status] ?? 'success'}>{tournament.status}</StatusPill>
            </div>
          ))}
        </CardContent>
      </Card>
    </Page>
  );
}
