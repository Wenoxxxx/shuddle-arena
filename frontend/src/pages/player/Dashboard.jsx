import { CalendarDays, Medal, Radio, Trophy } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import StatCard from '../../components/dashboard/StatCard';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import StatusPill from '../../components/shared/StatusPill';

const nextUp = [
  { time: 'Today · 18:00', title: 'Court 01 booked', detail: '1 hour · Northside Smash Arena', status: 'Confirmed' },
  { time: 'Sat · 10:00', title: 'Semifinal vs J. Santos', detail: 'Metro Open 2026 · Court 03', status: 'Scheduled' },
];

const activity = [
  { text: 'Checked in to Court 02 booking', when: '2h ago' },
  { text: 'Won quarterfinal vs D. Cruz (21–14, 21–17)', when: 'Yesterday' },
  { text: 'Registered for Northside Doubles Cup', when: '2 days ago' },
];

export default function Dashboard() {
  return (
    <Page>
      <PageHeader
        eyebrow="Game day"
        title="Ready to play, Alex?"
        description="Your bookings, matches, and ranking at a glance."
        actions={
          <Button size="sm" className="h-9 rounded-full bg-brand-accent px-4 text-sm font-medium text-white shadow-sm hover:bg-[#094d12]">
            Book a court
          </Button>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard title="My ranking" value="#4" icon={Medal} trend="+2" trendLabel="this month" />
        <StatCard title="Rating" value="1620" icon={Trophy} trend="+35" trendLabel="this week" />
        <StatCard title="Bookings this month" value="9" icon={CalendarDays} trend="+3" trendLabel="vs last month" />
        <StatCard title="Live matches" value="1" icon={Radio} trendLabel="Metro Open SF2" />
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.2fr_0.8fr]">
        <Card className="border-0 bg-card shadow-sm">
          <CardHeader className="pb-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <CardTitle className="font-display text-xl text-foreground">Up next</CardTitle>
                <CardDescription>Your next booking and match</CardDescription>
              </div>
              <Button variant="link" size="sm" className="h-auto p-0 text-brand-accent">My bookings</Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {nextUp.map((item) => (
              <div key={item.title} className="flex items-center gap-3 rounded-2xl border border-border bg-muted/20 p-4">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-accent/10 text-brand-accent">
                  <CalendarDays size={18} />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-foreground">{item.title}</p>
                  <p className="truncate text-xs text-muted-foreground">{item.time} · {item.detail}</p>
                </div>
                <StatusPill tone="success" className="shrink-0">{item.status}</StatusPill>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card className="border-0 bg-card shadow-sm">
          <CardHeader className="pb-4">
            <CardTitle className="font-display text-xl text-foreground">Recent activity</CardTitle>
            <CardDescription>Your latest moves</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {activity.map((item) => (
              <div key={item.text} className="rounded-2xl border border-border bg-muted/20 p-3">
                <p className="text-sm font-medium text-foreground">{item.text}</p>
                <p className="mt-1 text-xs text-muted-foreground">{item.when}</p>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </Page>
  );
}
