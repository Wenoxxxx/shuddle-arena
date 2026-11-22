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
const sports = ['all', 'badminton', 'pickleball'];
const periods = [['Morning', 0, 12], ['Afternoon', 12, 18], ['Evening', 18, 24]];
const time = hour => (hour % 12 || 12) + (hour % 24 < 12 ? ' am' : ' pm');
const peso = value => new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' }).format(value);
const courtInfo = court => [court.sport || 'Sport unspecified', court.type === 'vip' ? 'VIP' : court.type].filter(Boolean).join(' · ');

function useAvailability(date, sport) {
  const path = '/bookings/availability?' + new URLSearchParams({ date, ...(sport === 'all' ? {} : { sport }) });
  const [result, setResult] = useState(null);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let controller;
    function load() {
      controller?.abort();
      const request = new AbortController();
      controller = request;
      apiRequest(path, { signal: request.signal }).then(({ data }) => {
        if (!request.signal.aborted) setResult({ path, data });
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

function AvailabilityTable({ courts, highlighted, selection, onSelect, earlier, today }) {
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
            const selected = selection?.courtId === court._id && hour >= selection.start && hour < selection.end;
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
  const [sport, setSport] = useState('all');
  const [courtId, setCourtId] = useState('');
  const [highlight, setHighlight] = useState('');
  const [earlier, setEarlier] = useState(false);
  const [selection, setSelection] = useState(null);
  const [confirm, setConfirm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const { result, refresh } = useAvailability(date, sport);
  const courts = (result?.data || []).filter(court => !courtId || court._id === courtId);
  const court = courts.find(item => item._id === selection?.courtId);
  const valid = court && court.slots.slice(selection.start, selection.end).every(slot => slot.state === 'open');
  const summary = valid && [court.name, date, time(selection.start) + ' – ' + time(selection.end), peso(court.hourlyRate * (selection.end - selection.start))].join(' · ');
  function clearSelection() { setSelection(null); setConfirm(false); setNotice(''); }
  function choose(court, hour) {
    try { setSelection(selectHours(court, hour, selection)); setNotice(''); }
    catch (error) { setNotice(error.message); }
  }
  async function reserve() {
    if (!valid || saving) return;
    setSaving(true);
    try {
      await apiRequest('/bookings', { method: 'POST', body: { courtId: court._id, startAt: slotStart(date, selection.start), endAt: slotStart(date, selection.end) } });
      clearSelection();
      setNotice('Booking requested.');
      refresh();
    } catch (error) {
      setConfirm(false);
      if (error.status === 409) { setSelection(null); setNotice('This time was just taken'); refresh(); }
      else setNotice(error.message);
    } finally { setSaving(false); }
  }
  return <Page className="booking-page"><PageHeader eyebrow="Play" title="Book a Court" description="Choose a court and an open time for your session." />
    <div className="booking-toolbar"><div role="group" aria-label="Court layout" className="booking-switch">{views.map(([name, Icon]) =>
      <button key={name} aria-pressed={view === name} onClick={() => setView(name)}><Icon size={16} aria-hidden="true" />{name}</button>)}</div>
      <small>Times in Asia/Manila (UTC+8)</small></div>
    <section className="booking-panel" aria-label="Court availability">
      <div className="booking-controls"><label>Date<Input type="date" min={manilaDate()} max={manilaDate(new Date(), 30)} value={date}
        onChange={event => { if (validCalendarDate(event.target.value)) { clearSelection(); setDate(event.target.value); setEarlier(false); } }} /></label>
        <div><span>Sport</span><div className="booking-switch" role="group" aria-label="Sport">{sports.map(value =>
          <button key={value} aria-pressed={sport === value} onClick={() => { clearSelection(); setSport(value); setCourtId(''); setHighlight(''); }}>{value}</button>)}</div></div>
        <label>Filter courts<select value={courtId} onChange={event => { clearSelection(); setCourtId(event.target.value); }}>
          <option value="">All courts</option>{result?.data?.map(item => <option key={item._id} value={item._id}>{item.name}</option>)}</select></label></div>
      {!result ? <p role="status">Loading availability…</p> : result.error ? <p role="alert">{result.error} <Button onClick={refresh}>Retry</Button></p>
        : !courts.length ? <p>No courts available on this date</p> : view === 'Calendar' ? <>
          <div className="booking-key">{['open', 'booked', 'tournament', 'past / closed', 'selected'].map(state => <span key={state}><i data-state={state} />{state}</span>)}
            {date === manilaDate() && <button aria-pressed={earlier} onClick={() => setEarlier(!earlier)}>{earlier ? 'Hide earlier times' : 'Show earlier times'}</button>}</div>
          <AvailabilityTable courts={courts} highlighted={highlight} selection={valid ? selection : null} onSelect={choose} earlier={earlier} today={date === manilaDate()} /></>
          : <div className="booking-cards" data-view={view}>{courts.map(item => <article key={item._id}><div><h2>{item.name}</h2><small>{courtInfo(item)}</small></div>
            <p>{item.hourlyRate == null ? 'Rate unavailable' : peso(item.hourlyRate) + ' / hour'}</p>
            <Button size="sm" onClick={() => { clearSelection(); setView('Calendar'); setSport(item.sport || 'all'); setHighlight(item._id); }}>Choose time</Button></article>)}</div>}
    </section>
    {notice && <p role="status">{notice} {notice === 'Booking requested.' && <Link className="underline" to="/player/bookings">My Bookings</Link>}</p>}
    {selection && result?.data && !valid && <p role="status">This time was just taken</p>}
    {valid && view === 'Calendar' && <div className="booking-summary"><strong>{summary}</strong><div><Button variant="ghost" onClick={clearSelection}>Clear</Button>
      <Button onClick={() => setConfirm(true)}>Request booking</Button></div></div>}
    <Dialog open={Boolean(confirm && valid)} onOpenChange={open => { if (!saving) setConfirm(open); }}>
      <DialogContent><DialogHeader><DialogTitle>Confirm booking request</DialogTitle><DialogDescription>{summary} (Asia/Manila)</DialogDescription></DialogHeader>
        <DialogBody><Button disabled={saving} onClick={reserve}>{saving ? 'Requesting…' : 'Request booking'}</Button></DialogBody></DialogContent>
    </Dialog></Page>;
}
