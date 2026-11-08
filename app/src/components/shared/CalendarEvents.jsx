import { useEffect, useState } from 'react';
import Calendar from 'react-calendar';
import 'react-calendar/dist/Calendar.css';
import { CalendarDays } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/card';
import { calendarApi } from '../../lib/api';
import { dateKey, formatScheduleDate } from '../../lib/calendar-date';

const eventTime = value => value?.includes('T')
  ? new Date(value).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  : 'All day';

/** Day picker plus the bookings for the selected day; hidden behind the integration switch. */
export default function CalendarEvents({ date, onDateChange, className = '' }) {
  const key = dateKey(date);
  const [state, setState] = useState({ date: null, enabled: true, events: [], loading: true, error: '' });
  const loading = state.date !== key || state.loading;

  useEffect(() => {
    let active = true;
    calendarApi.events(key)
      .then(({ data }) => { if (active) setState({ date: key, ...data, loading: false, error: '' }); })
      .catch(failure => { if (active) setState({ date: key, enabled: true, events: [], loading: false, error: failure.message }); });
    return () => { active = false; };
  }, [key]);

  return <Card className={`flex flex-col border-0 bg-card shadow-sm ${className}`}>
    <CardHeader>
      <CardTitle className="flex items-center gap-2 font-display text-xl text-foreground">
        <CalendarDays size={19} className="text-brand-accent" /> Calendar
      </CardTitle>
      <CardDescription>Pick a day to view its bookings.</CardDescription>
    </CardHeader>
    <CardContent className="grid min-h-0 flex-1 gap-6 overflow-y-auto lg:grid-cols-[auto_1fr]">
      <Calendar value={date} onChange={onDateChange} className="w-full max-w-sm rounded-xl border border-border bg-card p-2 text-foreground" />
      <div>
        <p className="mb-3 text-sm font-semibold text-foreground">{formatScheduleDate(date)}</p>
        {loading ? <p role="status" className="text-sm text-muted-foreground">Loading events…</p>
          : state.error ? <p role="alert" className="text-sm text-destructive">Could not load calendar events: {state.error}</p>
          : !state.enabled ? <p className="text-sm text-muted-foreground">Calendar events are not enabled.</p>
          : state.events.length === 0 ? <p className="text-sm text-muted-foreground">No bookings scheduled.</p>
          : <ul className="space-y-2">
            {state.events.map(event => <li key={event.id} className="flex items-start gap-3 rounded-xl border border-border bg-muted/20 px-3 py-2.5">
              <span className="w-16 shrink-0 text-xs font-semibold text-brand-accent">{eventTime(event.start)}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold text-foreground">{event.title}</span>
                {event.location && <span className="block truncate text-xs text-muted-foreground">{event.location}</span>}
              </span>
            </li>)}
          </ul>}
      </div>
    </CardContent>
  </Card>;
}
