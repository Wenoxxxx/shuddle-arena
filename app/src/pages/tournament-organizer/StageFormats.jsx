import { schedulingApi } from '../../lib/api';
import { useEffect, useState } from 'react';
import { Input } from '../../components/ui/input';

import { longFormat, shortFormat, initialFormats } from '../../lib/category-formats';
const fields = { pointsPerGame:'Points per game',winBy:'Win by',cap:'Point cap',gamesPerMatch:'Games per match',slotMinutes:'Total slot (minutes)' };
function Stage({ label, value, change, disabled }) {
  const same = preset => Object.keys(preset).every(k => value[k] === preset[k]);
  const [custom,setCustom] = useState(!same(longFormat) && !same(shortFormat));
  return <fieldset disabled={disabled} className="min-w-0 space-y-2 rounded-lg border p-3">
    <legend className="px-1 text-sm font-medium">{label}</legend>
    <select aria-label={label} className="w-full rounded border bg-background p-2 text-sm" value={custom ? 'custom' : same(shortFormat) ? 'short' : 'long'}
      onChange={e => { setCustom(e.target.value === 'custom'); if (e.target.value !== 'custom') change(e.target.value === 'short' ? shortFormat : longFormat); }}>
      <option value="short">One game to 31 (20 min)</option><option value="long">Best of 3 to 21, cap 30 (30 min)</option><option value="custom">Custom</option>
    </select>
    {custom && <div className="grid gap-2 sm:grid-cols-2">{Object.entries(fields).map(([key,title]) => <label key={key} className="text-sm">{title}
      <Input type="number" min="1" step={key === 'gamesPerMatch' ? 2 : 1} max={key === 'gamesPerMatch' ? 3 : undefined} value={value[key]} onChange={e => change({...value,[key]:Number(e.target.value)})} />
    </label>)}</div>}
  </fieldset>;
}
export default function StageFormats({ value = initialFormats, change, reason, tournamentId, categoryId }) {
  const [fit,setFit] = useState(null);
  useEffect(()=>{
    if (!categoryId || reason) return;
    let active=true;
    const timer=setTimeout(()=>schedulingApi.preview(tournamentId,{categoryId,stageFormats:value}).then(r=>{if(active)setFit(r.data);}).catch(()=>{if(active)setFit(null);}),250);
    return ()=>{active=false;clearTimeout(timer);};
  },[categoryId,tournamentId,value,reason]);
  return <div className="space-y-2"><p className="text-sm">Each court slot includes briefing, warm-up, play and intervals.</p>
    {reason && <p className="text-sm" role="status">{reason}</p>}
    {['bracket','knockout'].map(stage => <Stage key={stage} label={stage === 'bracket' ? 'Bracket stage' : 'Knockout stage'} value={value[stage]}
      disabled={Boolean(reason)} change={next => change({...value,[stage]:next})} />)}
    {fit && <p role="status" className="text-sm">{fit.shortMatches ? `This will not fit in the available time: about ${fit.shortMatches} matches (${fit.shortMinutes} court-minutes) short` : `Fits: ${fit.requiredMinutes} required / ${fit.availableMinutes} available court-minutes`}</p>}
  </div>;
}
