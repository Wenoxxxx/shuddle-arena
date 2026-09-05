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

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard title="Today's check-ins" value="42" icon={UserCheck} trend="+9%" trendLabel="vs yesterday" />
        <StatCard title="Active courts" value="8 / 10" icon={Activity} trend="+1" trendLabel="since opening" />
        <StatCard title="Next booking" value="09:30" icon={Clock3} trendLabel="Northside Smash Club" />
        <StatCard title="Members today" value="86" icon={Users} trend="+14" trendLabel="from scheduled bookings" />
      </div>

      <div className="grid gap-6 xl:grid-cols-[0.95fr_1.05fr]">
        <Card className="border-0 bg-card shadow-sm">
          <CardHeader className="pb-4"><CardTitle className="font-display text-xl text-foreground">Court status</CardTitle><CardDescription>Live operational status</CardDescription></CardHeader>
          <CardContent className="space-y-3">
            {courtStatus.map((court) => (
              <div key={court.name} className="flex items-center gap-3 rounded-2xl border border-border bg-muted/20 p-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-accent/10 text-brand-accent"><Activity size={18} /></div>
                <div className="min-w-0 flex-1"><p className="text-sm font-semibold text-foreground">{court.name}</p><p className="truncate text-xs text-muted-foreground">{court.detail}</p></div>
                <StatusPill tone={court.tone}>{court.status}</StatusPill>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card className="border-0 bg-card shadow-sm">
          <CardHeader className="pb-4"><div className="flex items-center justify-between gap-3"><div><CardTitle className="font-display text-xl text-foreground">Check-in queue</CardTitle><CardDescription>Players arriving this morning</CardDescription></div><Button variant="link" size="sm" className="h-auto p-0 text-brand-accent">View all</Button></div></CardHeader>
          <CardContent className="space-y-2">
            {checkIns.map((checkIn) => (
              <div key={`${checkIn.time}-${checkIn.name}`} className="flex items-center gap-3 rounded-2xl border border-border bg-muted/20 p-3">
                <span className="w-12 font-display text-sm font-bold text-foreground">{checkIn.time}</span>
                <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold text-foreground">{checkIn.name}</p><p className="text-xs text-muted-foreground">{checkIn.court}</p></div>
                {checkIn.state === 'Checked in' ? <CheckCircle2 className="text-green-600" size={18} /> : <CalendarDays className="text-brand-text-mute" size={18} />}
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      <Card className="border-0 bg-card shadow-sm">
        <CardHeader className="pb-4"><CardTitle className="font-display text-xl text-foreground">Shift notes</CardTitle><CardDescription>Keep the next handoff clear</CardDescription></CardHeader>
        <CardContent><div className="rounded-2xl border border-brand-accent/20 bg-brand-accent/5 p-4 text-sm text-muted-foreground">Court 03 needs a quick clean after the 09:30 club booking. The tournament equipment delivery is expected at 13:00.</div></CardContent>
      </Card>
    </Page>
  );
}
