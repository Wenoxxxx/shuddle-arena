import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/input';
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../../components/ui/dialog';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import { apiRequest } from '../../lib/api';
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
  const columns = `70px repeat(${courts.length}, minmax(0, 1fr))`;
  return <div className="booking-scroll" tabIndex={0} role="region" aria-label="Hourly court availability">
    <div className="min-w-[560px] p-3">
      <div className="grid gap-2 pb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground booking-grid-head" style={{ gridTemplateColumns: columns }}>
        <span>Time</span>
        {courts.map(court => <span key={court._id} className="min-w-0 truncate" title={[court.name, courtInfo(court)].join(' · ')}>
          {court.name}
          <span className="block truncate text-[10px] font-medium normal-case tracking-normal text-muted-foreground">{court.openTime}–{court.closeTime}</span>
        </span>)}
      </div>
      <div className="grid gap-2" style={{ gridTemplateColumns: columns, gridTemplateRows: `repeat(${hours.length}, 54px)` }}>
        {hours.map((hour, index) => (
          <span key={hour} style={{ gridRow: index + 1 }} className="booking-grid-time flex items-center font-display text-sm font-medium tabular-nums text-muted-foreground">{String(hour).padStart(2, '0')}:00</span>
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
            return <span key={court._id + '-' + hour} style={cell} className="flex items-center truncate rounded-xl bg-gray-100 px-3 text-xs font-semibold text-gray-400">Closed</span>;
          }
          return <button key={court._id + '-' + hour} className="booking-cell" style={cell} data-state={selected ? 'selected' : slot.state} disabled={slot.state !== 'open'}
            aria-label={label} aria-pressed={selected} onClick={() => onSelect(court, hour)}>
            {selected ? 'Selected' : slot.state}</button>;
        }))}
      </div>
    </div></div>;
}

export default function BookCourtsPage() {
  const [date, setDate] = useState(() => manilaDate());

  const [courtId, setCourtId] = useState('');
  const [earlier, setEarlier] = useState(false);
  const [selections, setSelections] = useState([]);
  const [confirm, setConfirm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const { result, refresh } = useAvailability(date);
  const courts = (result?.data || []).filter(court => !courtId || court._id === courtId);
  const ranges = rangesFromHours(selections);
  const items = ranges.map(range => {
    const court = result?.data?.find(item => item._id === range.courtId);
    const available = court?.slots.slice(range.start, range.end).every(slot => slot.state === 'open');
    return { ...range, key: range.courtId + '-' + range.start, court, available, amount: (court?.hourlyRate ?? 0) * (range.end - range.start) };
  });
  const valid = items.length > 0 && items.every(item => item.available);
  const total = peso(items.reduce((sum, item) => sum + item.amount, 0));
  function clearSelection() { setSelections([]); setConfirm(false); setNotice(''); }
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
  return <Page className="booking-page"><PageHeader eyebrow="Play" title="Book a Court" description="Select open hours on one or more courts and times, then review your booking." />
    {result?.ongoingTournaments?.length > 0 && <aside className="booking-live" aria-labelledby="booking-live-title">
      <h2 id="booking-live-title">TOURNAMENT ONGOING</h2>
      <ul>{result.ongoingTournaments.map(event => <li key={event._id}><Link to={'/player/tournaments/' + event._id}>{event.name}</Link></li>)}</ul>
    </aside>}
    <div className="booking-toolbar"><small>Times in Asia/Manila (UTC+8)</small></div>
    <section className="booking-panel" aria-label="Court availability">
      <div className="booking-controls"><label>Date<Input type="date" min={manilaDate()} max={manilaDate(new Date(), 30)} value={date}
        onChange={event => { if (validCalendarDate(event.target.value)) { clearSelection(); setDate(event.target.value); setEarlier(false); } }} /></label>
        <label>Filter courts<select value={courtId} onChange={event => { setCourtId(event.target.value); }}>
          <option value="">All courts</option>{result?.data?.map(item => <option key={item._id} value={item._id}>{item.name}</option>)}</select></label></div>
      {!result ? <p role="status">Loading availability…</p> : result.error ? <p role="alert">{result.error} <Button onClick={refresh}>Retry</Button></p>
        : !courts.length ? <p>No courts available on this date</p> : <>
          <div className="booking-key">{['open', 'booked', 'tournament', 'past / closed', 'selected'].map(state => <span key={state}><i data-state={state} />{state}</span>)}
            {date === manilaDate() && <button aria-pressed={earlier} onClick={() => setEarlier(!earlier)}>{earlier ? 'Hide earlier times' : 'Show earlier times'}</button>}</div>
          <AvailabilityTable courts={courts} selections={selections} onSelect={choose} earlier={earlier} today={date === manilaDate()} /></>}
    </section>
    {notice && <p role="status">{notice} {notice === 'Booking requested.' && <Link className="underline" to="/player/bookings">My Bookings</Link>}</p>}
    {ranges.length > 0 && result?.data && !valid && !notice && <p role="status">This time was just taken</p>}
    {items.length > 0 && <div className="booking-summary"><div><strong>{date} &middot; {total}</strong><ul>{items.map(item => <li key={item.key}><strong>{item.court?.name || 'Court'}</strong> &middot; {time(item.start)} &ndash; {time(item.end)} ({item.end - item.start} hr{item.end - item.start === 1 ? '' : 's'}) &middot; {peso(item.amount)} {item.court && !item.available && '(unavailable)'} <button className="underline" aria-label={'Remove ' + item.court?.name + ' ' + time(item.start) + ' to ' + time(item.end)} onClick={() => removeRange(item.key)}>Remove</button></li>)}</ul></div><div><Button variant="ghost" onClick={clearSelection}>Clear</Button>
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
