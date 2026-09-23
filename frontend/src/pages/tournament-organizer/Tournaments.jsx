import { CalendarDays, Plus, Ticket, Trophy, Users } from 'lucide-react';
import { useState } from 'react';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import StatCard from '../../components/dashboard/StatCard';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import StatusPill from '../../components/shared/StatusPill';
import { generateInviteCode } from '../../lib/inviteCode';

const tournaments = [
  { name: 'Metro Open 2026', format: 'Singles', category: 'Open', status: 'In progress', dates: 'Sep 01 – Sep 12', entries: '32 / 32', fee: '₱750' },
  { name: 'Northside Doubles Cup', format: 'Doubles', category: 'Intermediate', status: 'Registration open', dates: 'Sep 15 – Sep 18', entries: '18 / 24', fee: '₱1,200' },
  { name: 'Junior Smash Series', format: 'Singles', category: 'U-18', status: 'Published', dates: 'Sep 20 – Sep 22', entries: '12 / 32', fee: '₱500' },
  { name: 'Summer Team Clash', format: 'Team', category: 'Corporate', status: 'Completed', dates: 'Aug 10 – Aug 12', entries: '8 / 8', fee: '₱5,000' },
  { name: 'Holiday Masters', format: 'Singles', category: 'Open', status: 'Draft', dates: 'Dec 18 – Dec 20', entries: '0 / 32', fee: '₱750' },
];

const statusTones = { Draft: 'neutral', Published: 'info', 'Registration open': 'warning', 'In progress': 'success', Completed: 'brand', Cancelled: 'danger' };

export default function TournamentsPage() {
  const [inviteCodes, setInviteCodes] = useState([
    { code: '482916', detail: 'Northside Doubles Cup · expires Sep 21' },
  ]);
  const history = tournaments.filter((t) => t.status === 'Completed');

  const createInviteCode = () => {
    // TODO: backend API — insert organizer_invites { tournamentId, createdBy,
    // code, active, expiresAt } and share the code with the invited player.
    setInviteCodes((prev) => [
      ...prev,
      { code: generateInviteCode(), detail: 'Northside Doubles Cup · expires in 7 days' },
    ]);
  };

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
        {tournaments.filter((t) => t.status !== 'Completed').map((tournament) => (
          <Card key={tournament.name} className="border-0 bg-card shadow-sm">
            <CardHeader>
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

      <Card className="border-0 bg-card shadow-sm">
        <CardHeader>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-2">
              <CardTitle className="font-display text-xl text-foreground">Co-organizer invite codes</CardTitle>
              <CardDescription>Share a 6-digit code so another player can help run your event.</CardDescription>
            </div>
            <Button onClick={createInviteCode} className="w-fit bg-brand-accent text-white hover:bg-[#094d12]">
              <Ticket size={16} /> New code
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {inviteCodes.map((invite) => (
            <div key={invite.code} className="flex flex-col gap-2 rounded-2xl border border-border bg-muted/20 p-4 sm:flex-row sm:items-center">
              <p className="font-display text-2xl font-bold tracking-[0.3em] text-foreground">{invite.code}</p>
              <p className="flex-1 text-xs text-muted-foreground sm:ml-2">{invite.detail}</p>
              <StatusPill tone="brand">Active</StatusPill>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card className="border-0 bg-card shadow-sm">
        <CardHeader>
          <CardTitle className="font-display text-xl text-foreground">Tournament history</CardTitle>
          <CardDescription>Past events for reference and reporting.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {history.map((tournament) => (
            <div key={tournament.name} className="flex flex-col gap-3 rounded-2xl border border-border bg-muted/20 p-4 sm:flex-row sm:items-center">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-foreground">{tournament.name}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {tournament.format} · {tournament.category} · {tournament.dates} · {tournament.entries} entries · {tournament.fee}
                </p>
              </div>
              <StatusPill tone={statusTones[tournament.status]}>{tournament.status}</StatusPill>
              <Button variant="link" size="sm" className="h-auto w-fit p-0 text-brand-accent">View report</Button>
            </div>
          ))}
        </CardContent>
      </Card>
    </Page>
  );
}
