import { useEffect, useState } from 'react';
import { Button } from '../../components/ui/Button';
import { FormSelect } from '../../components/ui/FormSelect';
import { Input } from '../../components/ui/input';
import { Skeleton } from '../../components/ui/skeleton';
import Pager from '../../components/shared/Pager';
import { useConfirm } from '../../hooks/use-confirm';
import { schedulingApi } from '../../lib/api';
import { clock12 } from '../../lib/calendar-date';

const dayFields = ['date','count','startTime','endTime','lunchStart','lunchEnd','dinnerStart','dinnerEnd'];
const copyDay = day => Object.fromEntries(dayFields.map(k => [k,day[k] ?? (k === 'count' ? 0 : '')]));
const span = (start,end) => start && end ? clock12(start)+'–'+clock12(end) : start || end ? clock12(start || end)+'+?' : '';
const describe = d => `${d.date}: ${d.count} courts, ${span(d.startTime,d.endTime)}${span(d.lunchStart,d.lunchEnd) ? ', lunch '+span(d.lunchStart,d.lunchEnd) : ''}${span(d.dinnerStart,d.dinnerEnd) ? ', dinner '+span(d.dinnerStart,d.dinnerEnd) : ''} (Manila)`;
// Generate-tab (summaryOnly) offers every fix, including category-format and rest changes;
// the Courts tab only offers options that change courts, days, hours or breaks.
const courtOption = key => ['court-','extend-','day-','break-','shorten-'].some(prefix => key.startsWith(prefix));

export default function CourtPlanner({ id,version,onRestChange,summaryOnly=false }) {
  const [fit,setFit]=useState(null), [preview,setPreview]=useState(null), [day,setDay]=useState(null);
  const [error,setError]=useState(''), [busy,setBusy]=useState(false), [reload,setReload]=useState(0);
  const [page,setPage]=useState(0);
  const [requestConfirm, confirmDialog]=useConfirm();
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
    if (!await requestConfirm({ title: 'Apply this change?', message: description, confirmLabel: 'Apply' })) return;
    setBusy(true);
    try {
      await schedulingApi.configure(id,{...change,scheduleRevision:fit.revision});
      if (change.option === 'rest') onRestChange?.();
      setDay(null);setPreview(null);setReload(n=>n+1);
    } catch(e){setError(e.message);} finally {setBusy(false);}
  }
  const shown=(day && preview) || fit;
  return <section className="space-y-3">
    {confirmDialog}
    <h3 className="text-sm font-semibold text-foreground">{summaryOnly ? 'Schedule fit' : 'Daily court planner'}</h3>
    {error && <p role="alert" className="flex flex-wrap items-center gap-2 text-sm text-destructive">{error} <Button size="sm" variant="outline" onClick={()=>setReload(n=>n+1)}>Retry</Button></p>}
    {!shown ? <Skeleton role="status" aria-label="Loading court windows" className="h-24 w-full" /> : <>
      {shown.days.map(d=><div key={d.date} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/60 bg-muted/30 px-3 py-2 text-sm">
        <div className="min-w-0"><p className="font-medium text-foreground">{describe(d)}</p><p className="text-xs text-muted-foreground">{d.matches ?? 0} matches · {d.requiredMinutes ?? 0} required / {d.availableMinutes ?? 0} available court-minutes</p></div>
        {!summaryOnly && <Button size="sm" variant="outline" onClick={()=>{setPreview(null);setDay(copyDay(d));}}>Edit day</Button>}
      </div>)}
      {!summaryOnly && !day && fit.listings?.length>0 && <details className="rounded-lg border border-border p-3"><summary className="cursor-pointer text-sm font-medium">Booking court links</summary>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">{fit.courts.map(c=><div className="grid gap-1.5 text-sm" key={c.id}>{c.name}
          <FormSelect label={'Booking link for '+c.name} disabled={busy} value={c.listing ?? ''} onValueChange={listingId=>{
            const listing=fit.listings.find(item=>item._id===listingId);
            apply({link:{courtId:c.id,listingId:listing?._id ?? null}},listing ? 'Link '+c.name+' to '+listing.name+'?' : 'Remove the booking link for '+c.name+'?');
          }} options={[{value:'',label:'Tournament only'},...fit.listings.map(item=>({value:item._id,label:item.name}))]} />
        </div>)}</div></details>}
      {day && <fieldset className="grid gap-3 sm:grid-cols-2"><legend className="text-sm font-medium">Plan for {day.date}</legend>
        {Object.entries({count:'Number of courts',startTime:'Start',endTime:'End',lunchStart:'Lunch starts',lunchEnd:'Lunch ends',dinnerStart:'Dinner starts',dinnerEnd:'Dinner ends'}).map(([k,title])=><label key={k} className="grid gap-1.5 text-sm">{title}
          <Input type={k==='count'?'number':'time'} min={k==='count'?0:undefined} value={day[k]} onChange={e=>{setPreview(null);setDay({...day,[k]:k==='count'?Number(e.target.value):e.target.value});}}/></label>)}
        <Button disabled={busy || !preview} onClick={()=>apply({day},'Save '+describe(day)+'?')}>Save day</Button>
        <Button variant="outline" onClick={()=>{setDay(null);setPreview(null);setError('');}}>Cancel</Button>
      </fieldset>}
      <p className="text-xs text-muted-foreground">Slots: {shown.lengths.join(', ') || 'No drawn matches'}{shown.lengths.length ? ' min' : ''} · {shown.requiredMinutes} required / {shown.availableMinutes} available court-minutes</p>
      {shown.shortMatches>0 && <div className="space-y-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3">
        <p role="alert" className="text-sm font-medium text-foreground">This will not fit in the available time: about {shown.shortMatches} matches ({shown.shortMinutes} court-minutes) short</p>
        {(summaryOnly ? shown.options : shown.options.filter(o => courtOption(o.key) && !day)).map(o=><Button key={o.key} size="sm" className="mr-2 h-auto whitespace-normal" variant="outline" disabled={busy} onClick={()=>{
          if(o.key.startsWith('day-')) {setDay(copyDay(o.change.day));return;}
          const detail=o.change.day ? describe(o.change.day) : o.label;
          apply({option:o.key},detail+'? '+o.shortMinutes+' court-minutes would remain short.');
        }}>{o.label} · +{o.gained} slots, {o.shortMinutes ? o.shortMinutes+' court-minutes short':'fits'}</Button>)}
      </div>}
      {summaryOnly && shown.pending.length>0 && <section className="space-y-2"><h4 className="text-sm font-semibold text-foreground">Unscheduled</h4>
        <ul className="space-y-1">{shown.pending.slice(page*10,page*10+10).map(m=><li className="rounded-lg border border-border/60 bg-muted/30 px-3 py-1.5 text-sm" key={m.id}>{m.round} · {m.number} — <span className="text-muted-foreground">{m.reason}</span></li>)}</ul>
        {shown.pending.length>10 && <Pager page={page} pageCount={Math.ceil(shown.pending.length/10)} label={'Page '+(page+1)+' of '+Math.ceil(shown.pending.length/10)} name="unscheduled page" onPrev={()=>setPage(page-1)} onNext={()=>setPage(page+1)} />}
      </section>}
    </>}
  </section>;
}
