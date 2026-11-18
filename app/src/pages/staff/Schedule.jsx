import { useRef, useState } from 'react';
import Calendar from 'react-calendar';
import { Activity, CalendarDays, CalendarPlus, ChevronLeft, ChevronRight, Clock3 } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import { Skeleton } from '../../components/ui/skeleton';
import StatCard from '../../components/dashboard/StatCard';
import BookingDialog from '../../components/shared/BookingDialog';
import CourtHoursDialog from '../../components/shared/CourtHoursDialog';
import FloatingScrollbar from '../../components/shared/FloatingScrollbar';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import { useApiQuery } from '../../hooks/use-api-query';
import { useIntegrationStatus } from '../../lib/use-integration-status';
import { dateKey, formatScheduleDate } from '../../lib/calendar-date';
import { courtOpenAt, isBookableCourt } from '../../lib/court-status';
import { bookingTone } from '../../lib/booking-colors';
import { CheckInsBoard } from './CheckIns';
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
  checked_in: 'bg-green-700 text-white',
  completed: 'bg-gray-200 text-gray-500',
  no_show: 'bg-red-100 text-red-700',
};

export default function SchedulePage() {
  const [tab, setTab] = useState('check-ins');
  const [day, setDay] = useState(() => new Date());
  const [month, setMonth] = useState(() => monthKey(new Date()));
  const [dialog, setDialog] = useState(null);
  const [hoursCourt, setHoursCourt] = useState(null);
  const courts = useApiQuery('/courts/all');

  const bookableCourts = courts.data.filter(isBookableCourt);
  const summary = useApiQuery(`/bookings/summary?month=${month}`);
  const bookings = useApiQuery(`/bookings?date=${dateKey(day)}&limit=100`);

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
  const showMonthCalendar = useIntegrationStatus('calendar', true);
  const scheduleScrollRef = useRef(null);
  return (
    <Page>
      <PageHeader title="Check-in & Schedules" description="Arrival queue, daily grid, and walk-ins in one place." />
      <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex w-fit gap-1 rounded-full border border-border bg-card p-1" role="tablist" aria-label="Schedule views">
        {[['check-ins', 'Check-ins'], ['schedule', 'Schedule']].map(([value, label]) => (
          <Button key={value} type="button" role="tab" aria-selected={tab === value} variant={tab === value ? 'default' : 'ghost'} size="sm" className="rounded-full" onClick={() => { setTab(value); if (value === 'schedule') reload(); }}>{label}</Button>
        ))}
        </div>
        {tab === 'schedule' ? <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-full border border-border bg-card px-2 py-1.5 shadow-sm">
            <Button variant="ghost" size="sm" className="h-8 w-8 rounded-full p-0" onClick={() => shiftDate(-1)} aria-label="Previous day"><ChevronLeft size={16} /></Button>
            <span className="flex items-center gap-2 px-2 text-sm font-semibold text-foreground">
              <CalendarDays size={15} className="text-brand-accent" /> {formatScheduleDate(day)}
            </span>
            <Button variant="ghost" size="sm" className="h-8 w-8 rounded-full p-0" onClick={() => shiftDate(1)} aria-label="Next day"><ChevronRight size={16} /></Button>
          </div>
          <Button className="w-fit bg-brand-accent text-white hover:bg-[#094d12]" onClick={() => setDialog({})}><CalendarPlus size={16} /> New booking</Button>
        </div> : null}
      </div>

      {tab === 'check-ins' ? <CheckInsBoard onChanged={reload} /> : <>
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard title="Bookings" value={String(live.length)} icon={CalendarDays} accent="blue" trendLabel={formatScheduleDate(day)} />
        <StatCard title="Booked hours" value={`${bookedHours}h`} icon={Clock3} accent="green" trendLabel={`of ${capacityHours}h capacity`} />
        <StatCard title="Utilization" value={`${utilization}%`} icon={Activity} accent="amber" trendLabel={`${bookableCourts.length} bookable courts`} />
      </div>

      <div className={`grid gap-6 ${showMonthCalendar ? 'xl:grid-cols-[0.8fr_1.2fr]' : ''}`}>
        {showMonthCalendar && <Card className="border-0 bg-card shadow-sm xl:h-[620px]">
          <CardHeader>
            <CardTitle>Month</CardTitle>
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
        </Card>}

        <Card className="daily-schedule-card relative border-0 bg-card shadow-sm xl:h-[620px]">
          <CardHeader className="shrink-0">
            <CardTitle>Daily schedule</CardTitle>
            <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-1 text-xs font-medium tabular-nums text-muted-foreground"><span className="size-1.5 rounded-full bg-muted-foreground/50" aria-hidden="true" />{live.length} bookings</p>
          </CardHeader>
          <CardContent ref={scheduleScrollRef} className="themed-scroll min-h-0 flex-1 overflow-y-auto">
            {bookings.loading ? <div role="status" aria-label="Loading daily schedule" className="space-y-2">{Array.from({ length: 6 }, (_, index) => <Skeleton key={index} className="h-11 w-full rounded-xl" />)}</div>
              : bookings.error ? <p role="alert" className="text-sm text-destructive">Could not load bookings: {bookings.error}</p>
              : courts.error ? <p role="alert" className="text-sm text-destructive">Could not load courts: {courts.error}</p>
              : courts.data.length === 0 ? <p className="text-sm text-muted-foreground">No courts are set up yet.</p>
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
                  <div className="grid gap-2" style={{ gridTemplateColumns: `70px repeat(${courts.data.length}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${hours.length}, 54px)` }}>
                    {hours.map((hour, index) => (
                      <span key={hour} style={{ gridRow: index + 1 }} className="flex items-center font-display text-base font-bold text-foreground">{`${String(hour).padStart(2, '0')}:00`}</span>
                    ))}
                    {courts.data.map((court, courtIndex) => hours.map((hour, hourIndex) => {
                      const cellStart = hourStart(day, hour).getTime();
                      const cell = { gridColumn: courtIndex + 2, gridRow: hourIndex + 1 };
                      const booking = live.find(item => String(item.courtId) === String(court._id)
                        && new Date(item.startAt).getTime() < cellStart + HOUR_MS && new Date(item.endAt).getTime() > cellStart);
                      if (!booking && !isBookableCourt(court)) {
                        return <span key={`${court._id}-${hour}`} style={cell} className="flex items-center truncate rounded-xl bg-gray-200 px-3 text-xs font-semibold text-gray-500">Offline</span>;
                      }
                      if (!booking && !courtOpenAt(court, hour)) {
                        return <span key={`${court._id}-${hour}`} style={cell} className="flex items-center truncate rounded-xl bg-gray-100 px-3 text-xs font-semibold text-gray-400">Closed</span>;
                      }
                      if (!booking) {
                        return <button key={`${court._id}-${hour}`} type="button" style={cell} onClick={() => setDialog({ courtId: court._id, hour })}
                          className="truncate rounded-xl border border-dashed border-border px-3 text-left text-xs font-semibold text-muted-foreground transition-colors hover:border-brand-accent hover:text-brand-accent">
                          Open
                        </button>;
                      }
                      if (new Date(booking.startAt).getTime() < cellStart) return null;
                      let span = 0;
                      for (let next = hourIndex; next < hours.length; next += 1) {
                        const nextStart = hourStart(day, hours[next]).getTime();
                        if (new Date(booking.startAt).getTime() < nextStart + HOUR_MS && new Date(booking.endAt).getTime() > nextStart) span += 1;
                        else break;
                      }
                      return <button key={booking._id} type="button" aria-label={`Manage ${booking.guestName || booking.playerName} booking on ${court.name}`} onClick={() => setDialog({ booking })}
                        style={{ gridColumn: courtIndex + 2, gridRow: `${hourIndex + 1} / span ${span}` }}
                        className={`truncate rounded-xl px-3 text-left text-xs font-semibold transition-opacity hover:opacity-85 ${bookingTone(booking, statusStyles, statusStyles.pending)}`}>
                        {booking.guestName || booking.playerName}
                      </button>;
                    }))}
                  </div>
                </div>
              </div>}
          </CardContent>
          <FloatingScrollbar scrollRef={scheduleScrollRef} thumbScale={0.5} />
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
      </>}
    </Page>
  );
}
