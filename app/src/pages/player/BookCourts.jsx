import { useEffect, useState } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '../../components/ui/Button';
import { FormSelect } from '../../components/ui/FormSelect';
import { Label } from '../../components/ui/label';
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../../components/ui/dialog';
import DatePicker from '../../components/shared/DatePicker';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import { apiRequest } from '../../lib/api';
import { useIsMobile } from '../../hooks/use-mobile';
import { clock12, shiftDateKey } from '../../lib/calendar-date';
import { manilaDate, rangesFromHours, slotStart, toggleHour, validCalendarDate } from '../../../../shared/booking-calendar.mjs';
import './booking-calendar.css';

const time = hour => (hour % 12 || 12) + (hour % 24 < 12 ? ' am' : ' pm');
const peso = value => new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' }).format(value);
const courtInfo = court => [court.sport || 'Sport unspecified', court.type === 'vip' ? 'VIP' : court.type].filter(Boolean).join(' · ');

function useAvailability(date) {
  const path = '/bookings/availability?' + new URLSearchParams({ date });
  const [result, setResult] = useState(null);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let controller;
    function load() {
      controller?.abort();
      const request = new AbortController();
      controller = request;
      apiRequest(path, { signal: request.signal }).then(({ data, ongoingTournaments = [] }) => {
        if (!request.signal.aborted) setResult({ path, data, ongoingTournaments });
      }).catch(error => {
        if (!request.signal.aborted) setResult({ path, error: error.message });
      });
    }
    load();
    const timer = setInterval(load, 30000);
    window.addEventListener('focus', load);
    return () => { controller.abort(); clearInterval(timer); window.removeEventListener('focus', load); };
  }, [path, version]);
  return { result: result?.path === path ? result : null, refresh: () => setVersion(value => value + 1) };
}

function AvailabilityTable({ courts, selections, onSelect, earlier, today }) {
  const opensAt = court => Math.floor(Number(court.openTime.slice(0, 2)));
  const closesAt = court => Math.ceil(Number(court.closeTime.slice(0, 2)) + Number(court.closeTime.slice(3)) / 60);
  const first = Math.min(...courts.map(opensAt));
  const last = Math.max(...courts.map(closesAt));
  const hours = Array.from({ length: last - first }, (_, index) => first + index)
    .filter(hour => !today || earlier || courts.some(court => !['closed', 'past'].includes(court.slots[hour].state)));
  if (!hours.length) return <p>No courts available on this date</p>;
  const columns = `5rem repeat(${courts.length}, minmax(0, 1fr))`;
  return <div className="booking-scroll" tabIndex={0} role="region" aria-label="Hourly court availability">
    <div style={{ minWidth: `${7 + courts.length * 9.5}rem` }}>
      <div className="booking-grid-head grid gap-x-3 px-4 text-sm font-semibold" style={{ gridTemplateColumns: columns }}>
        <span className="booking-grid-time flex items-center text-xs font-medium text-muted-foreground">Time</span>
        {courts.map(court => <span key={court._id} className="min-w-0 truncate py-3 text-center" title={[court.name, courtInfo(court)].join(' · ')}>
          {court.name}
          <span className="mt-0.5 block truncate text-xs font-normal tabular-nums text-muted-foreground">{clock12(court.openTime)}–{clock12(court.closeTime)}</span>
        </span>)}
      </div>
      <div className="grid gap-x-3 gap-y-2.5 p-4" style={{ gridTemplateColumns: columns, gridTemplateRows: `repeat(${hours.length}, 3rem)` }}>
        {hours.map((hour, index) => (
          <span key={hour} style={{ gridRow: index + 1 }} className="booking-grid-time flex items-center font-display text-sm font-medium tabular-nums text-muted-foreground">{clock12(`${hour}:00`)}</span>
        ))}
        {courts.map((court, courtIndex) => hours.map((hour, hourIndex) => {
          const slot = court.slots[hour];
          const cell = { gridColumn: courtIndex + 2, gridRow: hourIndex + 1 };
          const selected = slot.state === 'open' && selections.some(item => item.courtId === court._id && item.hour === hour);
          const label = [court.name, time(hour) + ' – ' + time(hour + 1), selected ? 'selected' : slot.state].join(', ');
          if (slot.state === 'tournament') {
            return <Link key={court._id + '-' + hour} className="booking-cell" style={cell} data-state="tournament" aria-label={label} title="No courts available - tournament ongoing" to={'/player/tournaments/' + slot.tournamentId}>Tournament ↗</Link>;
          }
          if (['past', 'closed'].includes(slot.state)) {
            return <span key={court._id + '-' + hour} style={cell} className="booking-cell" data-state="closed">Closed</span>;
          }
          return <button key={court._id + '-' + hour} className="booking-cell" style={cell} data-state={selected ? 'selected' : slot.state} disabled={slot.state !== 'open'}
            aria-label={label} aria-pressed={selected} onClick={() => onSelect(court, hour)}>
            {selected ? 'Selected' : slot.state}</button>;
        }))}
      </div>
    </div></div>;
}

const DAY_PERIODS = [['Morning', 0, 12], ['Afternoon', 12, 18], ['Evening', 18, 24]];

/** Phone view: each court is a dropdown. Closed, its ribbon shows the whole day so courts compare at a glance. */
function CourtDropdown({ court, expanded, selections, earlier, today, onToggle, onSelect }) {
  const picked = hour => selections.some(item => item.courtId === court._id && item.hour === hour);
  const first = Number(court.openTime.slice(0, 2));
  const last = Math.ceil(Number(court.closeTime.slice(0, 2)) + Number(court.closeTime.slice(3)) / 60);
  const day = court.slots.slice(first, last).map((slot, index) => {
    const hour = first + index;
    return { ...slot, hour, state: slot.state === 'open' && picked(hour) ? 'selected' : slot.state === 'past' ? 'closed' : slot.state };
  });
  const open = day.filter(slot => ['open', 'selected'].includes(slot.state)).length;
  const chosen = day.filter(slot => slot.state === 'selected').length;
  const shown = day.filter(slot => !today || earlier || slot.state !== 'closed');
  const panelId = 'court-hours-' + court._id;
  return <li className="booking-court" data-expanded={expanded || undefined}>
    <h3><button type="button" aria-expanded={expanded} aria-controls={panelId} onClick={onToggle}>
      <span className="booking-court-title"><strong>{court.name}</strong><span>{courtInfo(court)}</span></span>
      <span className="booking-court-price"><strong>{peso(court.hourlyRate)}</strong><span>per hour</span></span>
      <ChevronDown size={18} aria-hidden="true" />
      <span className="booking-ribbon" aria-hidden="true">{day.map(slot => <i key={slot.hour} data-state={slot.state} />)}</span>
      <span className="booking-court-hours"><span>{clock12(court.openTime)} to {clock12(court.closeTime)}</span>
        <span>{chosen > 0 && <b>{chosen} selected, </b>}{open ? `${open} open` : 'fully booked'}</span></span>
    </button></h3>
    <div id={panelId} hidden={!expanded} className="booking-court-panel">
      {!shown.length && <p className="text-sm text-muted-foreground">No hours left on this date. Try another day or court.</p>}
      {DAY_PERIODS.map(([period, from, to]) => {
        const slots = shown.filter(slot => slot.hour >= from && slot.hour < to);
        return slots.length > 0 && <section key={period} aria-label={`${court.name} ${period.toLowerCase()}`}>
          <h4>{period}</h4>
          <div className="booking-slots">{slots.map(slot => {
            const label = [court.name, time(slot.hour) + ' – ' + time(slot.hour + 1), slot.state].join(', ');
            const text = <><strong>{time(slot.hour)}</strong><span>{slot.state === 'tournament' ? 'Event' : slot.state}</span></>;
            if (slot.state === 'tournament') return <Link key={slot.hour} className="booking-cell" data-state="tournament" aria-label={label} to={'/player/tournaments/' + slot.tournamentId}>{text}</Link>;
            if (slot.state === 'closed') return <span key={slot.hour} className="booking-cell" data-state="closed">{text}</span>;
            return <button type="button" key={slot.hour} className="booking-cell" data-state={slot.state} disabled={slot.state === 'booked'}
              aria-label={label} aria-pressed={slot.state === 'selected'} onClick={() => onSelect(court, slot.hour)}>{text}</button>;
          })}</div>
        </section>;
      })}
    </div>
  </li>;
}

export default function BookCourtsPage() {
  const mobile = useIsMobile();
  const [date, setDate] = useState(() => manilaDate());

  const [courtId, setCourtId] = useState('');
  const [earlier, setEarlier] = useState(false);
  const [selections, setSelections] = useState([]);
  const [confirm, setConfirm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const { result, refresh } = useAvailability(date);
  const courts = (result?.data || []).filter(court => !courtId || court._id === courtId);
  // undefined = the player has not opened or closed a court yet, so the first one starts open.
  const [openCourt, setOpenCourt] = useState();
  const expandedCourt = courts.some(court => court._id === openCourt) || openCourt === null ? openCourt : courts[0]?._id;
  const ranges = rangesFromHours(selections);
  const items = ranges.map(range => {
    const court = result?.data?.find(item => item._id === range.courtId);
    const available = court?.slots.slice(range.start, range.end).every(slot => slot.state === 'open');
    return { ...range, key: range.courtId + '-' + range.start, court, available, amount: (court?.hourlyRate ?? 0) * (range.end - range.start) };
  });
  const valid = items.length > 0 && items.every(item => item.available);
  const total = peso(items.reduce((sum, item) => sum + item.amount, 0));
  function clearSelection() { setSelections([]); setConfirm(false); setNotice(''); }
  function pickDate(value) {
    // Clearing the picker returns to today because availability always needs a date.
    const next = value || manilaDate();
    if (next === date || !validCalendarDate(next)) return;
    clearSelection(); setDate(next); setEarlier(false);
  }
  function removeRange(key) {
    const range = ranges.find(item => item.courtId + '-' + item.start === key);
    if (range) setSelections(previous => previous.filter(item => !(item.courtId === range.courtId && item.hour >= range.start && item.hour < range.end)));
  }
  function choose(court, hour) {
    try {
      setSelections(toggleHour(court, hour, selections));
      setNotice('');
    }
    catch (error) { setNotice(error.message); }
  }
  async function reserve() {
    if (!valid || saving) return;
    setSaving(true);
    try {
      const slots = ranges.map(range => ({
        courtId: range.courtId, startAt: slotStart(date, range.start), endAt: slotStart(date, range.end),
      }));
      await apiRequest('/bookings', { method: 'POST', body: slots.length === 1 ? slots[0] : { slots } });
      clearSelection();
      setNotice('Booking requested.');
      refresh();
    } catch (error) {
      setConfirm(false);
      if (error.status === 409) { setNotice('This time was just taken'); refresh(); }
      else setNotice(error.message);
    } finally { setSaving(false); }
  }
  const itemList = <ul>{items.map(item => <li key={item.key}><strong>{item.court?.name || 'Court'}</strong> &middot; {time(item.start)} &ndash; {time(item.end)} ({item.end - item.start} hr{item.end - item.start === 1 ? '' : 's'}) &middot; {peso(item.amount)} {item.court && !item.available && '(unavailable)'} <button className="underline" aria-label={'Remove ' + item.court?.name + ' ' + time(item.start) + ' to ' + time(item.end)} onClick={() => removeRange(item.key)}>Remove</button></li>)}</ul>;
  return <Page className="booking-page"><PageHeader eyebrow="Play" title="Book a Court" description="Select open hours on one or more courts and times, then review your booking." />
    {result?.ongoingTournaments?.length > 0 && <aside className="booking-live" aria-labelledby="booking-live-title">
      <h2 id="booking-live-title">TOURNAMENT ONGOING</h2>
      <ul>{result.ongoingTournaments.map(event => <li key={event._id}><Link to={'/player/tournaments/' + event._id}>{event.name}</Link></li>)}</ul>
    </aside>}
    <section className="booking-panel" aria-label="Court availability">
      <div className="booking-controls">
        <div className="w-full sm:w-52"><Label htmlFor="booking-date">Date</Label>
          <div className="booking-date">
            {mobile && <Button variant="outline" size="icon" aria-label="Previous day" disabled={!validCalendarDate(shiftDateKey(date, -1))} onClick={() => pickDate(shiftDateKey(date, -1))}><ChevronLeft aria-hidden="true" /></Button>}
            <div className="min-w-0 flex-1"><DatePicker id="booking-date" label="Date" required min={manilaDate()} max={manilaDate(new Date(), 30)} value={date} onChange={pickDate} /></div>
            {mobile && <Button variant="outline" size="icon" aria-label="Next day" disabled={!validCalendarDate(shiftDateKey(date, 1))} onClick={() => pickDate(shiftDateKey(date, 1))}><ChevronRight aria-hidden="true" /></Button>}
          </div></div>
        <div className="w-full sm:w-48"><Label htmlFor="booking-court">Filter courts</Label>
          <FormSelect id="booking-court" label="Filter courts" className="rounded-lg" value={courtId || 'all'} onValueChange={value => setCourtId(value === 'all' ? '' : value)}
            options={[{ value: 'all', label: 'All courts' }, ...(result?.data || []).map(item => ({ value: item._id, label: item.name }))]} /></div>
        <small className="sm:ms-auto sm:self-end sm:pb-2.5">Times in Asia/Manila (UTC+8)</small>
      </div>
      {!result ? <p role="status">Loading availability…</p> : result.error ? <p role="alert">{result.error} <Button onClick={refresh}>Retry</Button></p>
        : !courts.length ? <p>No courts available on this date</p>
        : <>
          <div className="booking-key">{['open', 'booked', 'tournament', 'past / closed', 'selected'].map(state => <span key={state}><i data-state={state} />{state}</span>)}
            {date === manilaDate() && <Button variant="outline" size="sm" className="ms-auto" aria-pressed={earlier} onClick={() => setEarlier(!earlier)}>{earlier ? 'Hide earlier times' : 'Show earlier times'}</Button>}</div>
          {mobile ? <ul className="booking-court-list" aria-label="Courts">{courts.map(court => <CourtDropdown key={court._id} court={court} expanded={court._id === expandedCourt} selections={selections} earlier={earlier} today={date === manilaDate()}
            onToggle={() => setOpenCourt(court._id === expandedCourt ? null : court._id)} onSelect={choose} />)}</ul>
            : <AvailabilityTable courts={courts} selections={selections} onSelect={choose} earlier={earlier} today={date === manilaDate()} />}</>}
    </section>
    {notice && <p role="status">{notice} {notice === 'Booking requested.' && <Link className="underline" to="/player/bookings">My Bookings</Link>}</p>}
    {ranges.length > 0 && result?.data && !valid && !notice && <p role="status">This time was just taken</p>}
    {items.length > 0 && <div className="booking-summary">{mobile ? <details key={String(valid)} open={!valid}><summary><strong>{total}</strong><span>{selections.length} hr{selections.length === 1 ? '' : 's'}, {new Date(date + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</span></summary>{itemList}</details> : <div><strong>{date} &middot; {total}</strong>{itemList}</div>}<div><Button variant="ghost" onClick={clearSelection}>Clear</Button>
      <Button disabled={!valid} onClick={() => setConfirm(true)}>Request booking</Button></div></div>}
    <Dialog open={Boolean(confirm && valid)} onOpenChange={open => { if (!saving) setConfirm(open); }}>
      <DialogContent><DialogHeader><DialogTitle>Confirm booking request</DialogTitle><DialogDescription>{date} (Asia/Manila)</DialogDescription></DialogHeader>
        <DialogBody><ul>{items.map(item => <li key={item.key} className="flex items-baseline justify-between gap-3 py-1">
          <span><strong>{item.court?.name}</strong><br /><span className="text-sm text-muted-foreground">{time(item.start)} &ndash; {time(item.end)} &middot; {item.end - item.start} hr{item.end - item.start === 1 ? '' : 's'}</span></span>
          <span className="font-semibold tabular-nums">{peso(item.amount)}</span></li>)}
          <li className="mt-1 flex items-baseline justify-between gap-3 border-t border-border pt-2"><strong>Total</strong><strong className="tabular-nums">{total}</strong></li></ul>
          <Button disabled={saving} onClick={reserve}>{saving ? 'Requesting…' : 'Request booking'}</Button></DialogBody></DialogContent>
    </Dialog></Page>;
}
