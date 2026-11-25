import { useState } from 'react';
import Calendar from 'react-calendar';
import { CalendarDays } from 'lucide-react';
import { Button } from '../ui/Button';
import { Popover, PopoverContent, PopoverTrigger } from '../ui/popover';
import { dateKey } from '../../lib/calendar-date';
import './court-calendar.css';

// Values are plain YYYY-MM-DD; parse at local midnight so the day never shifts by timezone.
const dayOf = date => new Date(`${date}T00:00:00`);
// A birthdate's weekday is noise, and dropping it fits half-width phone fields.
const longDay = (date, weekday) => dayOf(date).toLocaleDateString(undefined, { ...(weekday && { weekday: 'short' }), month: 'short', day: 'numeric', year: 'numeric' });

/**
 * Date field: an outline Button that opens the house court-calendar in a shadcn Popover.
 * Pair it with a <Label htmlFor={id}>. `startView="decade"` suits far-off dates such as birthdates.
 */
export default function DatePicker({ id, value, min, max, onChange, placeholder = 'Any date', startView = 'month', showToday = true }) {
  const [open, setOpen] = useState(false);
  const today = dateKey(new Date());
  const pick = next => { onChange(next); setOpen(false); };
  return <Popover open={open} onOpenChange={setOpen}>
    <PopoverTrigger render={<Button id={id} type="button" variant="outline" className="h-10 w-full justify-start px-3 font-normal data-[popup-open]:border-brand-accent/60 data-[popup-open]:ring-3 data-[popup-open]:ring-brand-accent/20" />}>
      <CalendarDays aria-hidden="true" className="text-brand-accent" />
      <span className={value ? 'truncate text-foreground' : 'truncate text-muted-foreground'}>{value ? longDay(value, startView !== 'decade') : placeholder}</span>
    </PopoverTrigger>
    <PopoverContent align="start" sideOffset={6} className="w-72 gap-2">
      {/* Remount per open so the calendar starts on the chosen view each time. */}
      <Calendar key={String(open)} className="court-calendar" value={value ? dayOf(value) : null}
        defaultView={value ? 'month' : startView} defaultActiveStartDate={value ? dayOf(value) : max && max < today ? dayOf(max) : undefined}
        minDate={min ? dayOf(min) : undefined} maxDate={max ? dayOf(max) : undefined}
        minDetail={startView === 'decade' ? 'century' : 'year'} onChange={date => pick(dateKey(date))} />
      <div className="flex justify-between border-t border-border pt-2">
        {showToday ? <Button type="button" variant="ghost" size="sm" onClick={() => pick(today)} disabled={Boolean((min && today < min) || (max && today > max))}>Today</Button> : <span />}
        <Button type="button" variant="ghost" size="sm" onClick={() => pick('')} disabled={!value}>Clear</Button>
      </div>
    </PopoverContent>
  </Popover>;
}
