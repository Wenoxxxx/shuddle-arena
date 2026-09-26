import { ArrowRight, Bell, CalendarDays, ClipboardList, DollarSign, Plus, Radio, Trophy, Users } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import StatCard from '../../components/dashboard/StatCard';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import StatusPill from '../../components/shared/StatusPill';

const liveTournaments = [
  { name: 'Metro Open 2026', meta: 'Singles · Open · Sep 01 – Sep 12', stage: 'Semifinals · Court 03', entries: '32 / 32', filledPct: 100, status: 'In progress', tone: 'success' },
  { name: 'Northside Doubles Cup', meta: 'Doubles · Intermediate · Sep 15 – Sep 18', stage: 'Registration closes Sep 10', entries: '18 / 24', filledPct: 75, status: 'Registration open', tone: 'warning' },
  { name: 'Junior Smash Series', meta: 'Singles · U-18 · Sep 20 – Sep 22', stage: 'Bracket draw Sep 18', entries: '12 / 32', filledPct: 38, status: 'Published', tone: 'info' },
];

const upcomingMatches = [
  { time: '09:00', round: 'Quarterfinal 1', match: 'A. Morgan vs D. Cruz', court: 'Court 03', score: '21–14, 21–17', state: 'Completed', tone: 'success' },
  { time: '10:00', round: 'Semifinal 1', match: 'A. Morgan vs J. Santos', court: 'Court 03', score: 'Game 1 · 11–8', state: 'Live', tone: 'danger' },
  { time: '11:30', round: 'Semifinal 2', match: 'M. Reyes vs P. Aquino', court: 'Court 03', score: 'Starts in 45 min', state: 'Scheduled', tone: 'neutral' },
  { time: '14:00', round: 'Final', match: 'TBD vs TBD', court: 'Court 01', score: 'Winners advance', state: 'Scheduled', tone: 'neutral' },
];

const pipeline = [
  { label: 'Confirmed', value: 48, pct: 77, bar: 'bg-brand-accent' },
  { label: 'Pending review', value: 6, pct: 10, bar: 'bg-amber-400' },
  { label: 'Waitlisted', value: 8, pct: 13, bar: 'bg-blue-400' },
];

const attention = [
  { text: '6 registrations awaiting review', detail: 'Oldest waiting 2 days', action: 'Review', to: '/organizer/registrations' },
  { text: '2 entries unpaid past due', detail: '₱2,400 at risk', action: 'Nudge', to: '/organizer/registrations' },
  { text: 'Semifinal 2 needs a court confirm', detail: 'Court 03 · 11:30 today', action: 'Schedule', to: '/organizer/matches' },
];

function greeting() {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

export default function Dashboard() {
  return (
    <Page>
      <PageHeader
        eyebrow="Tournament office"
        title={`${greeting()}, Maria`}
        description="Everything running across your tournaments today."
        actions={
          <Button size="sm" className="h-9 rounded-full bg-brand-accent px-4 text-sm font-medium text-white shadow-sm hover:bg-[#094d12]">
            <Plus size={16} /> Create tournament
          </Button>
        }
      />

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <StatCard title="Active tournaments" value="3" icon={Trophy} trend="+1" trendLabel="this season" />
        <StatCard title="Total registrations" value="62" icon={Users} trend="+14" trendLabel="this week" />
        <StatCard title="Matches today" value="5" icon={CalendarDays} trend="2 live" trendLabel="across 2 courts" />
        <StatCard title="Registration revenue" value="₱48,600" icon={DollarSign} trend="+18%" trendLabel="vs last event" />
      </div>
      <section className="flex flex-col gap-3 rounded-xl border border-brand-accent/20 bg-brand-accent/5 p-3 lg:flex-row lg:items-center lg:justify-between" aria-label="Live event">
        <div className="min-w-0 space-y-1">
          <p className="flex items-center gap-2 text-xs font-medium text-brand-accent"><Radio size={14} /> Live now · Metro Open 2026</p>
          <h2 className="font-sans text-sm font-semibold">Semifinals day — 5 matches across 2 courts</h2>
          <p className="text-xs leading-relaxed text-muted-foreground">A. Morgan leads J. Santos 11–8 in game 1 on Court 03. Semifinal 2 serves at 11:30, final at 14:00.</p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-3">
          <Link to="/organizer/matches" className="inline-flex min-h-9 items-center gap-1 text-xs font-medium text-brand-accent hover:underline"><Radio size={14} /> Follow live scores</Link>
          <Link to="/organizer/brackets" className="inline-flex min-h-9 items-center gap-1 text-xs font-medium text-brand-accent hover:underline">View bracket <ArrowRight size={14} /></Link>
        </div>
      </section>


      <div className="grid items-start gap-3 md:grid-cols-2 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Card size="sm">
          <CardHeader>
            <div className="flex items-center gap-2">
              <Bell size={18} className="text-brand-accent" />
              <div className="space-y-2">
                <CardTitle className="font-display text-xl text-foreground">Needs attention</CardTitle>
                <CardDescription>3 items before the semifinals resume</CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent className="divide-y divide-border">
            {attention.map((item) => (
              <div key={item.text} className="flex flex-wrap items-center gap-2 py-2.5 first:pt-0 last:pb-0">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-foreground">{item.text}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">{item.detail}</p>
                </div>
                <Link to={item.to} className="w-fit shrink-0 text-sm font-semibold text-brand-accent hover:underline">
                  {item.action} →
                </Link>
              </div>
            ))}
          </CardContent>
        </Card>
        <Card size="sm">
          <CardHeader>
            <div className="flex items-center gap-2">
              <ClipboardList size={18} className="text-brand-accent" />
              <div className="space-y-2">
                <CardTitle className="font-display text-xl text-foreground">Registration pipeline</CardTitle>
                <CardDescription>62 entries across your events</CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {pipeline.map((stage) => (
              <div key={stage.label}>
                <div className="mb-1.5 flex items-center justify-between text-sm">
                  <span className="font-medium text-foreground">{stage.label}</span>
                  <span className="font-display font-bold text-foreground">{stage.value}</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-muted">
                  <div className={`h-full rounded-full ${stage.bar}`} style={{ width: `${stage.pct}%` }} />
                </div>
              </div>
            ))}
            <Link to="/organizer/registrations" className="inline-flex items-center gap-1 text-sm font-medium text-brand-accent hover:underline">
              Open registrations <ArrowRight size={15} />
            </Link>
          </CardContent>
        </Card>
        <Card size="sm">
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-2">
                <CardTitle className="font-display text-xl text-foreground">My tournaments</CardTitle>
                <CardDescription>Where each event stands right now</CardDescription>
              </div>
              <Link to="/organizer/tournaments" className="text-sm font-medium text-brand-accent hover:underline">View all</Link>
            </div>
          </CardHeader>
          <CardContent className="divide-y divide-border">
            {liveTournaments.map((tournament) => (
              <div key={tournament.name} className="py-2.5 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-accent/10 text-brand-accent">
                    <Trophy size={18} />
                  </div>
                  <div className="min-w-0 flex-1 basis-32">
                    <p className="text-sm font-semibold text-foreground">{tournament.name}</p>
                    <p className="text-xs text-muted-foreground">{tournament.meta}</p>
                  </div>
                  <StatusPill tone={tournament.tone} className="shrink-0">{tournament.status}</StatusPill>
                </div>
                <div className="mt-2 space-y-1">
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                    <div className="h-full rounded-full bg-brand-accent transition-all duration-300" style={{ width: `${tournament.filledPct}%` }} />
                  </div>
                  <p className="text-xs leading-relaxed text-muted-foreground">{tournament.entries} entries · {tournament.stage}</p>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card size="sm">
          <CardHeader>
            <CardTitle className="font-display text-xl text-foreground">Today&apos;s matches</CardTitle>
            <CardDescription>Metro Open 2026 · semifinals day</CardDescription>
          </CardHeader>
          <CardContent>
            <ol className="divide-y divide-border">
              {upcomingMatches.map((match) => (
                <li key={`${match.time}-${match.round}`} className="relative py-2.5 pl-4 first:pt-0 last:pb-0">
                  <span className={`absolute left-0 top-3 h-1.5 w-1.5 rounded-full ${
                    match.state === 'Live' ? 'bg-red-500' : match.state === 'Completed' ? 'bg-brand-accent' : 'bg-gray-300'
                  }`} />
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display text-base font-bold text-foreground">{match.time}</span>
                    {match.state === 'Live' ? (
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-red-100 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-red-700">
                        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-red-500" /> Live
                      </span>
                    ) : (
                      <StatusPill tone={match.tone}>{match.state}</StatusPill>
                    )}
                  </div>
                  <p className="mt-1 text-sm font-semibold text-foreground">{match.match}</p>
                  <p className="text-xs text-muted-foreground">{match.round} · {match.court} · {match.score}</p>
                </li>
              ))}
            </ol>
          </CardContent>
        </Card>

      </div>
    </Page>
  );
}
