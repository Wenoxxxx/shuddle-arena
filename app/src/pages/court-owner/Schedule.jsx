import { useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import StatCard from '../../components/dashboard/StatCard';
import CalendarEvents from '../../components/shared/CalendarEvents';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import { formatScheduleDate } from '../../lib/calendar-date';

const courts = ['Court 01', 'Court 02', 'Court 03', 'Court 04'];

const slots = [
  { time: '08:00', cells: [{ label: 'Open', style: 'open' }, { label: 'Open', style: 'open' }, { label: 'Open', style: 'open' }, { label: 'Maintenance', style: 'maintenance' }] },
  { time: '10:00', cells: [{ label: 'A. Morgan', style: 'booked' }, { label: 'Open', style: 'open' }, { label: 'Smash Club', style: 'booked' }, { label: 'Maintenance', style: 'maintenance' }] },
  { time: '12:00', cells: [{ label: 'Open', style: 'open' }, { label: 'M. Reyes', style: 'pending' }, { label: 'Open', style: 'open' }, { label: 'Maintenance', style: 'maintenance' }] },
  { time: '14:00', cells: [{ label: 'J. Santos', style: 'booked' }, { label: 'Open', style: 'open' }, { label: 'League', style: 'booked' }, { label: 'Open', style: 'open' }] },
  { time: '16:00', cells: [{ label: 'Open', style: 'open' }, { label: 'Open', style: 'open' }, { label: 'League', style: 'booked' }, { label: 'P. Aquino', style: 'pending' }] },
  { time: '18:00', cells: [{ label: 'D. Cruz', style: 'booked' }, { label: 'Open', style: 'open' }, { label: 'Open', style: 'open' }, { label: 'Open', style: 'open' }] },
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
        title="Schedule"
        description="Daily availability across every court at a glance."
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
        <StatCard title="Slots booked" value="68%" icon={CalendarDays} trend="+6%" trendLabel="vs yesterday" />
        <StatCard title="Pending requests" value="5" icon={CalendarDays} trendLabel="needs attention" />
        <StatCard title="Courts offline" value="1" icon={CalendarDays} trendLabel="maintenance" />
      </div>

      <Card className="border-0 bg-card shadow-sm">
        <CardHeader>
          <CardTitle className="font-display text-xl text-foreground">Court availability</CardTitle>
          <CardDescription>Tap a slot to update its availability or status.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="mb-4 flex flex-wrap gap-4 text-xs text-muted-foreground">
            <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-brand-accent" /> Booked</span>
            <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-amber-400" /> Pending</span>
            <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-muted-foreground/30" /> Open</span>
            <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-gray-300" /> Maintenance</span>
          </div>
          <div className="overflow-x-auto">
            <div className="min-w-[640px]">
              <div className="grid grid-cols-[80px_repeat(4,1fr)] gap-2 pb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                <span>Time</span>
                {courts.map((court) => <span key={court}>{court}</span>)}
              </div>
              <div className="space-y-2">
                {slots.map((slot) => (
                  <div key={slot.time} className="grid grid-cols-[80px_repeat(4,1fr)] items-center gap-2">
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

      <CalendarEvents date={date} onDateChange={setDate} />
    </Page>
  );
}
