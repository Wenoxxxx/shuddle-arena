import { useState } from 'react';
import { Input } from '../ui/input';
import DatePicker from './DatePicker';

/**
 * House date picker plus a time field for one YYYY-MM-DDTHH:mm value. Emits '' until both parts are set.
 * shortcut: reads `value` on mount only, give it a `key` if the parent ever needs to reset it.
 */
export default function DateTimePicker({ id, label, value, onChange, required = false }) {
  const [parts, setParts] = useState(() => { const [date = '', time = ''] = value.split('T'); return { date, time }; });
  function update(change) {
    const next = { ...parts, ...change };
    setParts(next);
    onChange(next.date && next.time ? `${next.date}T${next.time}` : '');
  }
  return <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,8.5rem)] gap-2">
    <DatePicker id={id} label={label} value={parts.date} required={required} placeholder="Pick a date" onChange={date => update({ date })} />
    <Input aria-label={`${label} time`} type="time" required={required} value={parts.time} onChange={event => update({ time: event.target.value })} />
  </div>;
}
