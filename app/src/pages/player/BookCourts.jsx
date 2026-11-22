import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarDays, Grid2X2, List } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/input';
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../../components/ui/dialog';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import { apiRequest } from '../../lib/api';
import { manilaDate, selectHours, slotStart, validCalendarDate } from '../../../../shared/booking-calendar.mjs';
import './booking-calendar.css';

const views = [['Grid', Grid2X2], ['List', List], ['Calendar', CalendarDays]];

const periods = [['Morning', 0, 12], ['Afternoon', 12, 18], ['Evening', 18, 24]];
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

function AvailabilityTable({ courts, highlighted, selections, onSelect, earlier, today }) {
  const hours = Array.from({ length: 24 }, (_, hour) => hour).filter(hour => courts.some(court =>
    hour >= Math.floor(Number(court.openTime.slice(0, 2))) && hour < Math.ceil(Number(court.closeTime.slice(0, 2)) + Number(court.closeTime.slice(3)) / 60)) &&
    (!today || earlier || courts.some(court => !['closed', 'past'].includes(court.slots[hour].state))));
  if (!hours.length) return <p>No courts available on this date</p>;
  return <div className="booking-scroll" tabIndex={0} role="region" aria-label="Hourly court availability">
    <table><thead><tr><th scope="col">Time</th>{courts.map(court => <th key={court._id} scope="col" data-highlight={court._id === highlighted}
      title={[court.name, courtInfo(court)].join(' · ')}><strong>{court.name}</strong><small>{courtInfo(court)}</small></th>)}</tr></thead>
      {periods.map(([period, from, to]) => {
        const rows = hours.filter(hour => hour >= from && hour < to);
        return rows.length > 0 && <tbody key={period}><tr className="booking-period"><th scope="rowgroup">{period}</th><td colSpan={courts.length} /></tr>
          {rows.map(hour => <tr key={hour}><th scope="row">{time(hour)}</th>{courts.map(court => {
            const slot = court.slots[hour];
            const selection = selections[court._id];
            const selected = slot.state === 'open' && selection?.courtId === court._id && hour >= selection.start && hour < selection.end;
            const label = [court.name, time(hour) + ' – ' + time(hour + 1), selected ? 'selected' : slot.state].join(', ');
            return <td key={court._id}>{slot.state === 'tournament'
              ? <Link className="booking-cell" data-state="tournament" aria-label={label} title="No courts available - tournament ongoing" to={'/player/tournaments/' + slot.tournamentId}>Tournament ↗</Link>
              : <button className="booking-cell" data-state={selected ? 'selected' : slot.state} disabled={slot.state !== 'open'}
                aria-label={label} aria-pressed={selected} onClick={() => onSelect(court, hour)}>
                {selected ? 'Selected' : ['past', 'closed'].includes(slot.state) ? '—' : slot.state}</button>}</td>;
          })}</tr>)}</tbody>;
      })}</table></div>;
}

export default function BookCourtsPage() {
  const [view, setView] = useState('Calendar');
  const [date, setDate] = useState(() => manilaDate());

  const [courtId, setCourtId] = useState('');
  const [highlight, setHighlight] = useState('');
  const [earlier, setEarlier] = useState(false);
  const [selections, setSelections] = useState({});
  const [confirm, setConfirm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const { result, refresh } = useAvailability(date);
  const courts = (result?.data || []).filter(court => !courtId || court._id === courtId);
  const ranges = Object.values(selections);
  const items = ranges.map(range => {
    const court = result?.data?.find(item => item._id === range.courtId);
    const available = court?.slots.slice(range.start, range.end).every(slot => slot.state === 'open');
    return { ...range, court, available, amount: (court?.hourlyRate ?? 0) * (range.end - range.start) };
  });
  const valid = items.length > 0 && items.every(item => item.available);
  const total = peso(items.reduce((sum, item) => sum + item.amount, 0));
  function clearSelection() { setSelections({}); setConfirm(false); setNotice(''); }
  function removeCourt(id) {
    setSelections(previous => {
      const next = { ...previous };
      delete next[id];
      return next;
    });
  }
  function choose(court, hour) {
    try {
      const range = selectHours(court, hour, selections[court._id]);
      setSelections(previous => ({ ...previous, [court._id]: range }));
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
  return <Page className="booking-page"><PageHeader eyebrow="Play" title="Book a Court" description="Select open hours on one or more courts, then review your booking." />
    {result?.ongoingTournaments?.length > 0 && <aside className="booking-live" aria-labelledby="booking-live-title">
      <h2 id="booking-live-title">TOURNAMENT ONGOING</h2>
      <ul>{result.ongoingTournaments.map(event => <li key={event._id}><Link to={'/player/tournaments/' + event._id}>{event.name}</Link></li>)}</ul>
    </aside>}
    <div className="booking-toolbar"><div role="group" aria-label="Court layout" className="booking-switch">{views.map(([name, Icon]) =>
      <button key={name} aria-pressed={view === name} onClick={() => setView(name)}><Icon size={16} aria-hidden="true" />{name}</button>)}</div>
      <small>Times in Asia/Manila (UTC+8)</small></div>
    <section className="booking-panel" aria-label="Court availability">
      <div className="booking-controls"><label>Date<Input type="date" min={manilaDate()} max={manilaDate(new Date(), 30)} value={date}
        onChange={event => { if (validCalendarDate(event.target.value)) { clearSelection(); setDate(event.target.value); setEarlier(false); } }} /></label>
        <label>Filter courts<select value={courtId} onChange={event => { setCourtId(event.target.value); }}>
          <option value="">All courts</option>{result?.data?.map(item => <option key={item._id} value={item._id}>{item.name}</option>)}</select></label></div>
      {!result ? <p role="status">Loading availability…</p> : result.error ? <p role="alert">{result.error} <Button onClick={refresh}>Retry</Button></p>
        : !courts.length ? <p>No courts available on this date</p> : view === 'Calendar' ? <>
          <div className="booking-key">{['open', 'booked', 'tournament', 'past / closed', 'selected'].map(state => <span key={state}><i data-state={state} />{state}</span>)}
            {date === manilaDate() && <button aria-pressed={earlier} onClick={() => setEarlier(!earlier)}>{earlier ? 'Hide earlier times' : 'Show earlier times'}</button>}</div>
          <AvailabilityTable courts={courts} highlighted={highlight} selections={selections} onSelect={choose} earlier={earlier} today={date === manilaDate()} /></>
          : <div className="booking-cards" data-view={view}>{courts.map(item => <article key={item._id}><div><h2>{item.name}</h2><small>{courtInfo(item)}</small></div>
            <p>{item.hourlyRate == null ? 'Rate unavailable' : peso(item.hourlyRate) + ' / hour'}</p>
            <Button size="sm" onClick={() => { setView('Calendar'); setHighlight(item._id); }}>Choose time</Button></article>)}</div>}
    </section>
    {notice && <p role="status">{notice} {notice === 'Booking requested.' && <Link className="underline" to="/player/bookings">My Bookings</Link>}</p>}
    {ranges.length > 0 && result?.data && !valid && !notice && <p role="status">This time was just taken</p>}
    {items.length > 0 && view === 'Calendar' && <div className="booking-summary"><div><strong>{date} &middot; {total}</strong><ul>{items.map(item => <li key={item.courtId}>{item.court?.name || 'Court'} &middot; {time(item.start)} &ndash; {time(item.end)} &middot; {peso(item.amount)} {item.court && !item.available && '(unavailable)'} <button className="underline" aria-label={'Remove ' + item.court?.name} onClick={() => removeCourt(item.courtId)}>Remove</button></li>)}</ul></div><div><Button variant="ghost" onClick={clearSelection}>Clear</Button>
      <Button disabled={!valid} onClick={() => setConfirm(true)}>Request booking</Button></div></div>}
    <Dialog open={Boolean(confirm && valid)} onOpenChange={open => { if (!saving) setConfirm(open); }}>
      <DialogContent><DialogHeader><DialogTitle>Confirm booking request</DialogTitle><DialogDescription>{date} (Asia/Manila) &middot; {total}<br />{items.map(item => <span className="block" key={item.courtId}>{item.court?.name} &middot; {time(item.start)} &ndash; {time(item.end)} &middot; {peso(item.amount)}</span>)}</DialogDescription></DialogHeader>
        <DialogBody><Button disabled={saving} onClick={reserve}>{saving ? 'Requesting…' : 'Request booking'}</Button></DialogBody></DialogContent>
    </Dialog></Page>;
}
