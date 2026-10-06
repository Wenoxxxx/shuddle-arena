import { CalendarDays, Medal, Radio, Trophy } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import StatCard from '../../components/dashboard/StatCard';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import StatusPill from '../../components/shared/StatusPill';
import { useAuth } from '../../app/auth';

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
  const { currentUser } = useAuth();
  return (
    <Page>
      <PageHeader
        eyebrow="Game day"
        title={`Ready to play, ${currentUser.profile.firstName}?`}
        description="Your bookings, matches, and ranking at a glance."
        actions={
          <Button size="sm" className="bg-brand-accent text-white shadow-sm hover:bg-[#094d12]">
            Book a court
          </Button>
        }
      />

      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <StatCard title="My ranking" value="#4" icon={Medal} trend="+2" trendLabel="this month" />
        <StatCard title="Rating" value="1620" icon={Trophy} trend="+35" trendLabel="this week" />
        <StatCard title="Bookings this month" value="9" icon={CalendarDays} trend="+3" trendLabel="vs last month" />
        <StatCard title="Live matches" value="1" icon={Radio} trendLabel="Metro Open SF2" />
      </div>

      <div className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Card size="sm" className="bg-card shadow-sm">
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-1">
                <CardTitle className="text-base font-semibold text-foreground">Up next</CardTitle>
                <CardDescription>Your next booking and match</CardDescription>
              </div>
              <Button variant="link" size="sm" className="h-auto p-0 text-brand-accent">My bookings</Button>
            </div>
          </CardHeader>
          <CardContent className="divide-y divide-border">
            {nextUp.map((item) => (
              <div key={item.title} className="flex flex-wrap items-center gap-2 py-3 first:pt-0 last:pb-0">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-accent/10 text-brand-accent">
                  <CalendarDays size={17} />
                </div>
                <div className="min-w-0 flex-1 basis-36">
                  <p className="text-sm font-semibold text-foreground">{item.title}</p>
                  <p className="text-xs leading-relaxed text-muted-foreground">{item.time} · {item.detail}</p>
                </div>
                <StatusPill tone="success" className="shrink-0">{item.status}</StatusPill>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card size="sm" className="bg-card shadow-sm">
          <CardHeader>
            <CardTitle className="text-base font-semibold text-foreground">Recent activity</CardTitle>
            <CardDescription>Your latest moves</CardDescription>
          </CardHeader>
          <CardContent className="divide-y divide-border">
            {activity.map((item) => (
              <div key={item.text} className="py-2.5 first:pt-0 last:pb-0">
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
