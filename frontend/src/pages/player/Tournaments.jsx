import { CalendarDays, Trophy, Users } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import StatCard from '../../components/dashboard/StatCard';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import StatusPill from '../../components/shared/StatusPill';

const openTournaments = [
  { name: 'Northside Doubles Cup', format: 'Doubles · Intermediate', closes: 'Closes Sep 10', fee: '₱1,200', spots: '6 spots left', mine: true },
  { name: 'Junior Smash Series', format: 'Singles · U-18', closes: 'Closes Sep 15', fee: '₱500', spots: '20 spots left', mine: false },
  { name: 'Holiday Masters', format: 'Singles · Open', closes: 'Closes Dec 01', fee: '₱750', spots: '32 spots left', mine: false },
];

const myEntries = [
  { tournament: 'Metro Open 2026', detail: 'Singles · Seed 4', status: 'Confirmed', payment: 'Paid' },
  { tournament: 'Northside Doubles Cup', detail: 'Doubles · with R. Diaz', status: 'Pending', payment: 'Unpaid' },
];

export default function TournamentsPage() {
  return (
    <Page>
      <PageHeader
        eyebrow="Compete"
        title="Tournaments"
        description="Enter events and follow your registrations."
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard title="My entries" value="2" icon={Trophy} trendLabel="1 confirmed" />
        <StatCard title="Open events" value="3" icon={CalendarDays} trendLabel="register before close" />
        <StatCard title="Teammates" value="1" icon={Users} trendLabel="doubles partner" />
      </div>

      <Card className="border-0 bg-card shadow-sm">
        <CardHeader>
          <CardTitle className="font-display text-xl text-foreground">My registrations</CardTitle>
          <CardDescription>Events you have entered.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {myEntries.map((entry) => (
            <div key={entry.tournament} className="flex flex-col gap-3 rounded-2xl border border-border bg-muted/20 p-4 sm:flex-row sm:items-center">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-foreground">{entry.tournament}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">{entry.detail}</p>
              </div>
              <StatusPill tone={entry.status === 'Confirmed' ? 'success' : 'warning'}>{entry.status}</StatusPill>
              <StatusPill tone={entry.payment === 'Paid' ? 'success' : 'danger'}>{entry.payment}</StatusPill>
              {entry.payment === 'Unpaid' && (
                <Button variant="link" size="sm" className="h-auto w-fit p-0 text-brand-accent">Pay fee</Button>
              )}
            </div>
          ))}
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-3">
        {openTournaments.map((tournament) => (
          <Card key={tournament.name} className="border-0 bg-card shadow-sm">
            <CardHeader className="pb-2">
              <div className="flex items-start justify-between gap-3">
                <CardTitle className="font-display text-lg text-foreground">{tournament.name}</CardTitle>
                {tournament.mine && <StatusPill tone="brand">Entered</StatusPill>}
              </div>
              <CardDescription>{tournament.format}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="text-xs text-muted-foreground">{tournament.closes} · {tournament.spots}</p>
              <div className="flex items-center justify-between border-t border-border pt-3">
                <span className="text-sm font-bold text-foreground">{tournament.fee}<span className="text-xs font-normal text-muted-foreground"> entry</span></span>
                <Button
                  size="sm"
                  className={`h-8 rounded-full px-3 text-xs font-semibold ${tournament.mine ? 'bg-muted text-muted-foreground' : 'bg-brand-accent text-white hover:bg-[#094d12]'}`}
                  disabled={tournament.mine}
                >
                  {tournament.mine ? 'Entered' : 'Register'}
                </Button>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </Page>
  );
}
