import { useEffect, useState } from 'react';
import { CalendarDays } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/card';
import { calendarApi } from '../../lib/api';

const eventTime = value => value?.includes('T')
  ? new Date(value).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  : 'All day';

/** Read-only Google Calendar events for a day; hidden behind the integration switch. */
export default function CalendarEvents({ date }) {
  const [state, setState] = useState({ date: null, enabled: true, events: [], loading: true, error: '' });
  const loading = state.date !== date || state.loading;

  useEffect(() => {
    let active = true;
    calendarApi.events(date)
      .then(({ data }) => { if (active) setState({ date, ...data, loading: false, error: '' }); })
      .catch(failure => { if (active) setState({ date, enabled: true, events: [], loading: false, error: failure.message }); });
    return () => { active = false; };
  }, [date]);

  return <Card className="border-0 bg-card shadow-sm">
    <CardHeader>
      <CardTitle className="flex items-center gap-2 font-display text-xl text-foreground">
        <CalendarDays size={19} className="text-brand-accent" /> Cal.com
      </CardTitle>
      <CardDescription>Bookings synced from Cal.com.</CardDescription>
    </CardHeader>
    <CardContent>
      {loading ? <p role="status" className="text-sm text-muted-foreground">Loading events…</p>
        : state.error ? <p role="alert" className="text-sm text-destructive">Could not load calendar events: {state.error}</p>
        : !state.enabled ? <p className="text-sm text-muted-foreground">Cal.com is not enabled.</p>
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
    </CardContent>
  </Card>;
}
