import { useState } from 'react';
import Calendar from 'react-calendar';
import { Activity, CalendarDays, CalendarPlus, ChevronLeft, ChevronRight, Clock3, Plus } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import StatCard from '../../components/dashboard/StatCard';
import BookingDialog from '../../components/shared/BookingDialog';
import CourtHoursDialog from '../../components/shared/CourtHoursDialog';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import { useApiQuery } from '../../hooks/use-api-query';
import { dateKey, formatScheduleDate } from '../../lib/calendar-date';
import { courtApi } from '../../lib/api';
import { courtOpenAt, isBookableCourt } from '../../lib/court-status';
import '../../components/shared/court-calendar.css';

const OPEN_HOUR = 8;
const CLOSE_HOUR = 22;
const HOURS_PER_COURT = CLOSE_HOUR - OPEN_HOUR;
const HOUR_MS = 3600000;

const monthKey = value => dateKey(value).slice(0, 7);
const hourStart = (day, hour) => {
  const start = new Date(day);
  start.setHours(hour, 0, 0, 0);
  return start;
};

const dayLevel = (summary, courtCount) => {
  if (!summary?.bookings) return 'empty';
  return summary.bookedMinutes / (courtCount * HOURS_PER_COURT * 60) >= 0.9 ? 'full' : 'partial';
};

const levels = {
  empty: { label: 'Empty', dot: 'bg-gray-300' },
  partial: { label: 'Partly booked', dot: 'bg-amber-400' },
  full: { label: 'Full', dot: 'bg-brand-accent' },
};

const statusStyles = {
  pending: 'bg-amber-100 text-amber-700',
  confirmed: 'bg-brand-accent text-white',
  checked_in: 'bg-blue-100 text-blue-700',
  completed: 'bg-gray-200 text-gray-500',
  no_show: 'bg-red-100 text-red-700',
};

export default function SchedulePage() {
  const facilities = useApiQuery('/facilities/mine?limit=100');
  const facility = facilities.data[0];

  if (facilities.loading) return <Page><PageHeader eyebrow="Operations" title="Court Schedule" description="Loading your facility…" /></Page>;
  if (facilities.error || !facility) {
    return <Page>
      <PageHeader eyebrow="Operations" title="Court Schedule" description="Bookings for your facility." />
      <p role="alert" className="text-sm text-destructive">{facilities.error || 'No facility is assigned to your account yet.'}</p>
    </Page>;
  }
  return <ScheduleBoard facility={facility} />;
}

function ScheduleBoard({ facility }) {
  const [day, setDay] = useState(() => new Date());
  const [month, setMonth] = useState(() => monthKey(new Date()));
  const [dialog, setDialog] = useState(null);
  const [hoursCourt, setHoursCourt] = useState(null);
  const [courtError, setCourtError] = useState('');
  const courts = useApiQuery(`/facilities/${facility._id}/courts`);

  const addCourt = async () => {
    setCourtError('');
    try {
      await courtApi.add(facility._id);
      courts.reload();
    } catch (failure) {
      setCourtError(failure.message);
    }
  };
  const bookableCourts = courts.data.filter(isBookableCourt);
  const summary = useApiQuery(`/bookings/summary?facilityId=${facility._id}&month=${month}`);
  const bookings = useApiQuery(`/bookings?facilityId=${facility._id}&date=${dateKey(day)}&limit=100`);

  const shiftDate = days => setDay(current => {
    const next = new Date(current);
    next.setDate(next.getDate() + days);
    return next;
  });

  const live = bookings.data.filter(booking => !['cancelled', 'no_show'].includes(booking.status));
  const bookedHours = live.reduce((total, booking) => total + (booking.durationMinutes ?? 0), 0) / 60;
  const capacityHours = bookableCourts.length * HOURS_PER_COURT;
  const utilization = capacityHours ? Math.round(bookedHours / capacityHours * 100) : 0;
  const summaryByDay = Object.fromEntries(summary.data.map(item => [item.date, item]));

  const firstHour = Math.min(OPEN_HOUR, ...live.map(booking => new Date(booking.startAt).getHours()));
  const lastHour = Math.max(CLOSE_HOUR - 1, ...live.map(booking => new Date(new Date(booking.endAt).getTime() - 1).getHours()));
  const hours = Array.from({ length: lastHour - firstHour + 1 }, (_, index) => firstHour + index);

  const reload = () => {
    bookings.reload();
    summary.reload();
  };

  return (
    <Page>
      <PageHeader
        eyebrow="Operations"
        title="Court Schedule"
        description={`${facility.name} · Click an open slot to add a walk-in, or a booking to edit it.`}
        actions={<>
          <div className="flex items-center gap-1 rounded-full border border-border bg-card px-2 py-1.5 shadow-sm">
            <Button variant="ghost" size="sm" className="h-8 w-8 rounded-full p-0" onClick={() => shiftDate(-1)} aria-label="Previous day"><ChevronLeft size={16} /></Button>
            <span className="flex items-center gap-2 px-2 text-sm font-semibold text-foreground">
              <CalendarDays size={15} className="text-brand-accent" /> {formatScheduleDate(day)}
            </span>
            <Button variant="ghost" size="sm" className="h-8 w-8 rounded-full p-0" onClick={() => shiftDate(1)} aria-label="Next day"><ChevronRight size={16} /></Button>
          </div>
          <Button variant="outline" className="w-fit rounded-full" onClick={addCourt}><Plus size={16} /> Add court</Button>
          <Button className="w-fit bg-brand-accent text-white hover:bg-[#094d12]" onClick={() => setDialog({})}><CalendarPlus size={16} /> New booking</Button>
        </>}
      />
      {courtError && <p role="alert" className="text-sm text-destructive">{courtError}</p>}

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard title="Bookings" value={String(live.length)} icon={CalendarDays} trendLabel={formatScheduleDate(day)} />
        <StatCard title="Booked hours" value={`${bookedHours}h`} icon={Clock3} trendLabel={`of ${capacityHours}h capacity`} />
        <StatCard title="Utilization" value={`${utilization}%`} icon={Activity} trendLabel={`${bookableCourts.length} bookable courts`} />
      </div>

      <div className="grid gap-6 xl:grid-cols-[0.8fr_1.2fr]">
        <Card className="h-fit border-0 bg-card shadow-sm">
          <CardHeader>
            <CardTitle className="font-display text-xl text-foreground">Month</CardTitle>
            <CardDescription>Each day shows how full the courts are.</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="mb-4 flex flex-wrap gap-4 text-xs text-muted-foreground">
              {Object.entries(levels).map(([key, level]) => (
                <span key={key} className="flex items-center gap-1.5"><span className={`h-2.5 w-2.5 rounded-full ${level.dot}`} /> {level.label}</span>
              ))}
            </div>
            <Calendar
              className="court-calendar"
              value={day}
              onChange={setDay}
              onActiveStartDateChange={({ activeStartDate }) => activeStartDate && setMonth(monthKey(activeStartDate))}
              tileContent={({ date, view }) => {
                if (view !== 'month') return null;
                const level = levels[dayLevel(summaryByDay[dateKey(date)], bookableCourts.length)];
                return <span className={`mx-auto mt-1 block h-1.5 w-1.5 rounded-full ${level.dot}`} aria-label={level.label} />;
              }}
            />
          </CardContent>
        </Card>

        <Card className="border-0 bg-card shadow-sm">
          <CardHeader>
            <CardTitle className="font-display text-xl text-foreground">Daily schedule</CardTitle>
            <CardDescription>Every booking on every court, in order.</CardDescription>
          </CardHeader>
          <CardContent>
            {bookings.loading ? <p role="status" className="text-sm text-muted-foreground">Loading bookings…</p>
              : bookings.error ? <p role="alert" className="text-sm text-destructive">Could not load bookings: {bookings.error}</p>
              : courts.error ? <p role="alert" className="text-sm text-destructive">Could not load courts: {courts.error}</p>
              : courts.data.length === 0 ? <p className="text-sm text-muted-foreground">No courts are set up at this facility yet.</p>
              : <div className="overflow-x-auto">
                <div className="min-w-[560px]">
                  <div className="grid gap-2 pb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground" style={{ gridTemplateColumns: `70px repeat(${courts.data.length}, minmax(0, 1fr))` }}>
                    <span>Time</span>
                    {courts.data.map(court => <span key={court._id} className="flex min-w-0 items-center justify-between gap-1">
                      <span className="min-w-0 truncate">
                        {court.name}
                        <span className="block truncate text-[10px] font-medium normal-case tracking-normal text-muted-foreground">{court.openTime ?? '08:00'}–{court.closeTime ?? '22:00'}</span>
                      </span>
                      <button type="button" aria-label={`Edit hours for ${court.name}`} onClick={() => setHoursCourt(court)} className="shrink-0 rounded p-0.5 text-muted-foreground transition-colors hover:text-brand-accent"><Clock3 size={13} /></button>
                    </span>)}
                  </div>
                  <div className="space-y-2">
                    {hours.map(hour => {
                      const cellStart = hourStart(day, hour).getTime();
                      return <div key={hour} className="grid items-center gap-2" style={{ gridTemplateColumns: `70px repeat(${courts.data.length}, minmax(0, 1fr))` }}>
                        <span className="font-display text-base font-bold text-foreground">{`${String(hour).padStart(2, '0')}:00`}</span>
                        {courts.data.map(court => {
                          const booking = live.find(item => String(item.courtId) === String(court._id)
                            && new Date(item.startAt).getTime() < cellStart + HOUR_MS && new Date(item.endAt).getTime() > cellStart);
                          if (!booking && !isBookableCourt(court)) {
                            return <span key={court._id} className="truncate rounded-xl bg-gray-200 px-3 py-2.5 text-xs font-semibold text-gray-500">Offline</span>;
                          }
                          if (!booking && !courtOpenAt(court, hour)) {
                            return <span key={court._id} className="truncate rounded-xl bg-gray-100 px-3 py-2.5 text-xs font-semibold text-gray-400">Closed</span>;
                          }
                          if (!booking) {
                            return <button key={court._id} type="button" onClick={() => setDialog({ courtId: court._id, hour })}
                              className="truncate rounded-xl border border-dashed border-border px-3 py-2.5 text-left text-xs font-semibold text-muted-foreground transition-colors hover:border-brand-accent hover:text-brand-accent">
                              Open
                            </button>;
                          }
                          const starts = new Date(booking.startAt).getTime() >= cellStart;
                          return <button key={court._id} type="button" onClick={() => setDialog({ booking })}
                            className={`truncate rounded-xl px-3 py-2.5 text-left text-xs font-semibold transition-opacity hover:opacity-85 ${statusStyles[booking.status] ?? statusStyles.pending}`}>
                            {starts ? (booking.guestName || booking.playerName) : ''}
                          </button>;
                        })}
                      </div>;
                    })}
                  </div>
                </div>
              </div>}
          </CardContent>
        </Card>
      </div>

      {hoursCourt && <CourtHoursDialog
        court={hoursCourt}
        onClose={() => setHoursCourt(null)}
        onSaved={() => { setHoursCourt(null); courts.reload(); }}
      />}

      {dialog && <BookingDialog
        day={day}
        courts={courts.data}
        booking={dialog.booking}
        initial={dialog}
        onClose={() => setDialog(null)}
        onSaved={() => { setDialog(null); reload(); }}
      />}
    </Page>
  );
}
