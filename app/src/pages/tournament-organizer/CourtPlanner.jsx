import { useEffect, useState } from 'react';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/input';
import { schedulingApi } from '../../lib/api';

const dayFields = ['date','count','startTime','endTime','lunchStart','lunchEnd','dinnerStart','dinnerEnd'];
const copyDay = day => Object.fromEntries(dayFields.map(k => [k,day[k] ?? (k === 'count' ? 0 : '')]));
const span = (start,end) => start && end ? start+'–'+end : start || end ? (start || end)+'+?' : '';
const describe = d => `${d.date}: ${d.count} courts, ${d.startTime}–${d.endTime}${span(d.lunchStart,d.lunchEnd) ? ', lunch '+span(d.lunchStart,d.lunchEnd) : ''}${span(d.dinnerStart,d.dinnerEnd) ? ', dinner '+span(d.dinnerStart,d.dinnerEnd) : ''} (Manila)`;
// Generate-tab (summaryOnly) offers every fix, including category-format and rest changes;
// the Courts tab only offers options that change courts, days, hours or breaks.
const courtOption = key => ['court-','extend-','day-','break-','shorten-'].some(prefix => key.startsWith(prefix));

export default function CourtPlanner({ id,version,onRestChange,summaryOnly=false }) {
  const [fit,setFit]=useState(null), [preview,setPreview]=useState(null), [day,setDay]=useState(null);
  const [error,setError]=useState(''), [busy,setBusy]=useState(false), [reload,setReload]=useState(0);
  const [page,setPage]=useState(0);
  useEffect(()=>{
    let active=true;
    schedulingApi.fit(id,summaryOnly).then(r=>{ if(active){setFit(r.data);setError('');setPage(0);} }).catch(e=>{if(active)setError(e.message);});
    return ()=>{active=false;};
  },[id,version,reload,summaryOnly]);
  useEffect(()=>{
    let active=true;
    if (!day) return;
    const timer=setTimeout(()=>schedulingApi.preview(id,day).then(r=>{if(active){setPreview(r.data);setError('');}}).catch(e=>{if(active){setPreview(null);setError(e.message);}}),250);
    return ()=>{active=false;clearTimeout(timer);};
  },[id,day]);
  async function apply(change,description) {
    if (!window.confirm(description)) return;
    setBusy(true);
    try {
      await schedulingApi.configure(id,{...change,scheduleRevision:fit.revision});
      if (change.option === 'rest') onRestChange?.();
      setDay(null);setPreview(null);setReload(n=>n+1);
    } catch(e){setError(e.message);} finally {setBusy(false);}
  }
  const shown=(day && preview) || fit;
  return <section className="space-y-3">
    <h3 className="font-semibold">{summaryOnly ? 'Schedule fit' : 'Daily court planner'}</h3>
    {error && <p role="alert">{error} <Button variant="link" onClick={()=>setReload(n=>n+1)}>Retry</Button></p>}
    {!shown ? <p role="status">Loading court windows…</p> : <>
      {shown.days.map(d=><div key={d.date} className="flex flex-wrap items-center justify-between gap-2 rounded border p-2 text-sm">
        <div>{describe(d)}<p>{d.matches ?? 0} matches · {d.requiredMinutes ?? 0} required / {d.availableMinutes ?? 0} available court-minutes</p></div>
        {!summaryOnly && <Button variant="outline" onClick={()=>{setPreview(null);setDay(copyDay(d));}}>Edit day</Button>}
      </div>)}
      {!summaryOnly && !day && fit.listings?.length>0 && <details><summary>Booking court links</summary>
        {fit.courts.map(c=><label className="grid gap-1 text-sm" key={c.id}>{c.name}
          <select className="rounded border bg-background p-2" disabled={busy} value={c.listing} onChange={e=>{
            const listing=fit.listings.find(item=>item._id===e.target.value);
            apply({link:{courtId:c.id,listingId:listing?._id ?? null}},listing ? 'Link '+c.name+' to '+listing.name+'?' : 'Remove the booking link for '+c.name+'?');
          }}><option value="">Tournament only</option>{fit.listings.map(item=><option key={item._id} value={item._id}>{item.name}</option>)}</select>
        </label>)}</details>}
      {day && <fieldset className="grid gap-2 rounded border p-3 sm:grid-cols-2"><legend>Plan for {day.date}</legend>
        {Object.entries({count:'Number of courts',startTime:'Start',endTime:'End',lunchStart:'Lunch starts',lunchEnd:'Lunch ends',dinnerStart:'Dinner starts',dinnerEnd:'Dinner ends'}).map(([k,title])=><label key={k} className="text-sm">{title}
          <Input type={k==='count'?'number':'time'} min={k==='count'?0:undefined} value={day[k]} onChange={e=>{setPreview(null);setDay({...day,[k]:k==='count'?Number(e.target.value):e.target.value});}}/></label>)}
        <Button disabled={busy || !preview} onClick={()=>apply({day},'Save '+describe(day)+'?')}>Save day</Button>
        <Button variant="outline" onClick={()=>{setDay(null);setPreview(null);setError('');}}>Cancel</Button>
      </fieldset>}
      <p className="text-sm">Slots: {shown.lengths.join(', ') || 'No drawn matches'}{shown.lengths.length ? ' min' : ''} · {shown.requiredMinutes} required / {shown.availableMinutes} available court-minutes</p>
      {shown.shortMatches>0 && <div className="space-y-2 rounded border border-amber-500 p-3">
        <p role="alert">This will not fit in the available time: about {shown.shortMatches} matches ({shown.shortMinutes} court-minutes) short</p>
        {(summaryOnly ? shown.options : shown.options.filter(o => courtOption(o.key) && !day)).map(o=><Button key={o.key} className="mr-2 h-auto whitespace-normal" variant="outline" disabled={busy} onClick={()=>{
          if(o.key.startsWith('day-')) {setDay(copyDay(o.change.day));return;}
          const detail=o.change.day ? describe(o.change.day) : o.label;
          apply({option:o.key},detail+'? '+o.shortMinutes+' court-minutes would remain short.');
        }}>{o.label} · +{o.gained} slots, {o.shortMinutes ? o.shortMinutes+' court-minutes short':'fits'}</Button>)}
      </div>}
      {summaryOnly && shown.pending.length>0 && <section><h4>Unscheduled</h4>{shown.pending.slice(page*10,page*10+10).map(m=><p className="text-sm" key={m.id}>{m.round} · {m.number} — {m.reason}</p>)}
        {shown.pending.length>10 && <div><Button disabled={!page} onClick={()=>setPage(page-1)}>Previous</Button> Page {page+1} of {Math.ceil(shown.pending.length/10)} <Button disabled={(page+1)*10>=shown.pending.length} onClick={()=>setPage(page+1)}>Next</Button></div>}
      </section>}
    </>}
  </section>;
}
