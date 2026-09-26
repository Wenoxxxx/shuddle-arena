import { Activity, CalendarDays, CheckCircle2, Clock3, UserCheck, Users } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import StatCard from '../../components/dashboard/StatCard';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import StatusPill from '../../components/shared/StatusPill';

const courtStatus = [
  { name: 'Court 01', status: 'In use', detail: 'Alyssa Morgan · until 10:00', tone: 'info' },
  { name: 'Court 02', status: 'Available', detail: 'Ready for next booking', tone: 'success' },
  { name: 'Court 03', status: 'Cleaning', detail: 'Ready at 10:15', tone: 'warning' },
  { name: 'Court 04', status: 'Maintenance', detail: 'Net replacement scheduled', tone: 'danger' },
];

const checkIns = [
  { name: 'Alyssa Morgan', court: 'Court 01', time: '09:00', state: 'Checked in' },
  { name: 'Northside Smash Club', court: 'Court 03', time: '09:30', state: 'Expected' },
  { name: 'Marco Reyes', court: 'Court 02', time: '10:00', state: 'Expected' },
  { name: 'Jamie Santos', court: 'Court 01', time: '10:30', state: 'Expected' },
];

export default function Dashboard() {
  return (
    <Page>
      <PageHeader
        eyebrow="Operations center"
        title="Today at the arena"
        description="Keep the courts moving and the next players ready."
        actions={
          <Button size="sm" className="h-9 rounded-full bg-brand-accent px-4 text-sm font-medium text-white shadow-sm hover:bg-[#094d12]">New check-in</Button>
        }
      />

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <StatCard title="Today's check-ins" value="42" icon={UserCheck} trend="+9%" trendLabel="vs yesterday" />
        <StatCard title="Active courts" value="8 / 10" icon={Activity} trend="+1" trendLabel="since opening" />
        <StatCard title="Next booking" value="09:30" icon={Clock3} trendLabel="Northside Smash Club" />
        <StatCard title="Members today" value="86" icon={Users} trend="+14" trendLabel="from scheduled bookings" />
      </div>

      <div className="grid items-start gap-3 md:grid-cols-2 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="min-w-0 space-y-3">
          <Card size="sm">
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="space-y-1"><CardTitle>Check-in queue</CardTitle><CardDescription>Players arriving this morning</CardDescription></div>
                <Button variant="link" size="sm" className="h-auto p-0 text-brand-accent">View all</Button>
              </div>
            </CardHeader>
            <CardContent className="divide-y divide-border">
              {checkIns.map((checkIn) => (
                <div key={`${checkIn.time}-${checkIn.name}`} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                  <span className="w-12 shrink-0 text-sm font-semibold tabular-nums">{checkIn.time}</span>
                  <div className="min-w-0 flex-1"><p className="text-sm font-medium">{checkIn.name}</p><p className="text-xs text-muted-foreground">{checkIn.court}</p></div>
                  {checkIn.state === 'Checked in' ? <CheckCircle2 className="shrink-0 text-green-600" size={18} /> : <CalendarDays className="shrink-0 text-brand-text-mute" size={18} />}
                </div>
              ))}
            </CardContent>
          </Card>
          <Card size="sm">
            <CardHeader><CardTitle>Shift notes</CardTitle><CardDescription>Keep the next handoff clear</CardDescription></CardHeader>
            <CardContent className="text-sm leading-relaxed text-muted-foreground">Court 03 needs a quick clean after the 09:30 club booking. The tournament equipment delivery is expected at 13:00.</CardContent>
          </Card>
        </div>
        <Card size="sm">
          <CardHeader><CardTitle>Court status</CardTitle><CardDescription>Live operational status</CardDescription></CardHeader>
          <CardContent className="divide-y divide-border">
            {courtStatus.map((court) => (
              <div key={court.name} className="flex flex-wrap items-center gap-2 py-2.5 first:pt-0 last:pb-0">
                <Activity size={16} className="shrink-0 text-brand-accent" />
                <div className="min-w-0 flex-1 basis-28"><p className="text-sm font-medium">{court.name}</p><p className="text-xs leading-relaxed text-muted-foreground">{court.detail}</p></div>
                <StatusPill tone={court.tone}>{court.status}</StatusPill>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </Page>
  );
}
