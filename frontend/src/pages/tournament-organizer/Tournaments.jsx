import { CalendarDays, Plus, Trophy, Users } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import StatCard from '../../components/dashboard/StatCard';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import StatusPill from '../../components/shared/StatusPill';

const tournaments = [
  { name: 'Metro Open 2026', format: 'Singles', category: 'Open', status: 'In progress', dates: 'Sep 01 – Sep 12', entries: '32 / 32', fee: '₱750' },
  { name: 'Northside Doubles Cup', format: 'Doubles', category: 'Intermediate', status: 'Registration open', dates: 'Sep 15 – Sep 18', entries: '18 / 24', fee: '₱1,200' },
  { name: 'Junior Smash Series', format: 'Singles', category: 'U-18', status: 'Published', dates: 'Sep 20 – Sep 22', entries: '12 / 32', fee: '₱500' },
  { name: 'Summer Team Clash', format: 'Team', category: 'Corporate', status: 'Completed', dates: 'Aug 10 – Aug 12', entries: '8 / 8', fee: '₱5,000' },
  { name: 'Holiday Masters', format: 'Singles', category: 'Open', status: 'Draft', dates: 'Dec 18 – Dec 20', entries: '0 / 32', fee: '₱750' },
];

const statusTones = { Draft: 'neutral', Published: 'info', 'Registration open': 'warning', 'In progress': 'success', Completed: 'brand', Cancelled: 'danger' };

export default function TournamentsPage() {
  return (
    <Page>
      <PageHeader
        eyebrow="Events"
        title="Tournaments"
        description="Create events and follow each one from draft to finals."
        actions={<Button className="w-fit bg-brand-accent text-white hover:bg-[#094d12]"><Plus size={16} /> Create tournament</Button>}
      />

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
                <StatusPill tone={statusTones[tournament.status]} className="shrink-0">{tournament.status}</StatusPill>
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
    </Page>
  );
}
