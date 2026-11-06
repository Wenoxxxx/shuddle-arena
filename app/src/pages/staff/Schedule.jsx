import { useState } from 'react';
import { Activity, CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import StatCard from '../../components/dashboard/StatCard';
import CalendarEvents from '../../components/shared/CalendarEvents';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import StatusPill from '../../components/shared/StatusPill';
import { dateKey, formatScheduleDate } from '../../lib/calendar-date';

const courts = ['Court 01', 'Court 02', 'Court 03', 'Court 04'];

const slots = [
  { time: '08:00', cells: [{ label: 'In use', style: 'booked' }, { label: 'Open', style: 'open' }, { label: 'Cleaning', style: 'pending' }, { label: 'Maintenance', style: 'maintenance' }] },
  { time: '10:00', cells: [{ label: 'A. Morgan', style: 'booked' }, { label: 'M. Reyes', style: 'pending' }, { label: 'Smash Club', style: 'booked' }, { label: 'Maintenance', style: 'maintenance' }] },
  { time: '12:00', cells: [{ label: 'Open', style: 'open' }, { label: 'Open', style: 'open' }, { label: 'League', style: 'booked' }, { label: 'Open', style: 'open' }] },
  { time: '14:00', cells: [{ label: 'J. Santos', style: 'booked' }, { label: 'Open', style: 'open' }, { label: 'League', style: 'booked' }, { label: 'P. Aquino', style: 'pending' }] },
  { time: '16:00', cells: [{ label: 'Open', style: 'open' }, { label: 'Open', style: 'open' }, { label: 'Open', style: 'open' }, { label: 'Open', style: 'open' }] },
  { time: '18:00', cells: [{ label: 'D. Cruz', style: 'booked' }, { label: 'Open', style: 'open' }, { label: 'Open', style: 'open' }, { label: 'Open', style: 'open' }] },
];

const courtStatus = [
  { name: 'Court 01', status: 'In use', detail: 'Alyssa Morgan · until 10:00', tone: 'info' },
  { name: 'Court 02', status: 'Available', detail: 'Ready for next booking', tone: 'success' },
  { name: 'Court 03', status: 'Cleaning', detail: 'Ready at 10:15', tone: 'warning' },
  { name: 'Court 04', status: 'Maintenance', detail: 'Net replacement scheduled', tone: 'danger' },
];

const cellStyles = {
  booked: 'bg-brand-accent text-white',
  pending: 'bg-amber-100 text-amber-700',
  open: 'bg-muted/60 text-muted-foreground',
  maintenance: 'bg-gray-200 text-gray-500',
};

export default function SchedulePage() {
  const [date, setDate] = useState(() => new Date());
  const shiftDate = days => setDate(current => {
    const next = new Date(current);
    next.setDate(next.getDate() + days);
    return next;
  });

  return (
    <Page>
      <PageHeader
        eyebrow="Operations"
        title="Court Schedule"
        description="Today's play and live court availability."
        actions={
          <div className="flex items-center gap-1 rounded-full border border-border bg-card px-2 py-1.5 shadow-sm">
            <Button variant="ghost" size="sm" className="h-8 w-8 rounded-full p-0" onClick={() => shiftDate(-1)} aria-label="Previous day"><ChevronLeft size={16} /></Button>
            <span className="flex items-center gap-2 px-2 text-sm font-semibold text-foreground">
              <CalendarDays size={15} className="text-brand-accent" /> {formatScheduleDate(date)}
            </span>
            <Button variant="ghost" size="sm" className="h-8 w-8 rounded-full p-0" onClick={() => shiftDate(1)} aria-label="Next day"><ChevronRight size={16} /></Button>
          </div>
        }
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard title="Courts in use" value="3 / 4" icon={Activity} trendLabel="right now" />
        <StatCard title="Bookings today" value="24" icon={CalendarDays} trend="+8%" trendLabel="vs yesterday" />
        <StatCard title="Courts offline" value="1" icon={Activity} trendLabel="maintenance" />
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.25fr_0.75fr]">
        <Card className="border-0 bg-card shadow-sm">
          <CardHeader>
            <CardTitle className="font-display text-xl text-foreground">Daily schedule</CardTitle>
            <CardDescription>Every booking on every court, in order.</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="mb-4 flex flex-wrap gap-4 text-xs text-muted-foreground">
              <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-brand-accent" /> In use</span>
              <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-amber-400" /> Turning over</span>
              <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-muted-foreground/30" /> Open</span>
              <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-gray-300" /> Maintenance</span>
            </div>
            <div className="overflow-x-auto">
              <div className="min-w-[560px]">
                <div className="grid grid-cols-[70px_repeat(4,1fr)] gap-2 pb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  <span>Time</span>
                  {courts.map((court) => <span key={court}>{court}</span>)}
                </div>
                <div className="space-y-2">
                  {slots.map((slot) => (
                    <div key={slot.time} className="grid grid-cols-[70px_repeat(4,1fr)] items-center gap-2">
                      <span className="font-display text-base font-bold text-foreground">{slot.time}</span>
                      {slot.cells.map((cell, index) => (
                        <div key={`${slot.time}-${courts[index]}`} className={`truncate rounded-xl px-3 py-2.5 text-xs font-semibold ${cellStyles[cell.style]}`}>
                          {cell.label}
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="border-0 bg-card shadow-sm">
          <CardHeader>
            <CardTitle className="font-display text-xl text-foreground">Court status</CardTitle>
            <CardDescription>Update availability as the day changes.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {courtStatus.map((court) => (
              <div key={court.name} className="rounded-2xl border border-border bg-muted/20 p-3">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-accent/10 text-brand-accent">
                    <Activity size={18} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-foreground">{court.name}</p>
                    <p className="truncate text-xs text-muted-foreground">{court.detail}</p>
                  </div>
                  <StatusPill tone={court.tone}>{court.status}</StatusPill>
                </div>
                <div className="mt-2 text-right">
                  <Button variant="link" size="sm" className="h-auto p-0 text-brand-accent">Update status</Button>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      <CalendarEvents date={dateKey(date)} />
    </Page>
  );
}
