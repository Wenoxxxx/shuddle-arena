import { schedulingApi } from '../../lib/api';
import { useEffect, useState } from 'react';
import { FormSelect } from '../../components/ui/FormSelect';
import { Input } from '../../components/ui/input';

import { initialFormats } from '../../lib/category-formats';
import { presetsFor } from '../../lib/sports';
const fields = { pointsPerGame:'Points per game',winBy:'Win by',cap:'Point cap',gamesPerMatch:'Games per match',slotMinutes:'Total slot (minutes)' };
function Stage({ label, value, change, disabled, sport }) {
  const presets = presetsFor(sport);
  const same = preset => Object.keys(preset).every(k => value[k] === preset[k]);
  const matching = presets.find(preset => same(preset.format));
  const [custom,setCustom] = useState(!matching);
  return <fieldset disabled={disabled} className="min-w-0 space-y-2">
    <legend className="px-1 text-sm font-medium">{label}</legend>
    <FormSelect label={label} disabled={disabled} value={custom || !matching ? 'custom' : matching.key}
      onValueChange={key => { setCustom(key === 'custom'); const preset = presets.find(item => item.key === key); if (preset) change(preset.format); }}
      options={[...presets.map(preset => ({ value: preset.key, label: preset.label })), { value: 'custom', label: 'Custom' }]} />
    {custom && <div className="grid gap-2 sm:grid-cols-2">{Object.entries(fields).map(([key,title]) => <label key={key} className="grid gap-1.5 text-sm">{title}
      <Input type="number" min="1" step={key === 'gamesPerMatch' ? 2 : 1} max={key === 'gamesPerMatch' ? 3 : undefined} value={value[key]} onChange={e => change({...value,[key]:Number(e.target.value)})} />
    </label>)}</div>}
  </fieldset>;
}
export default function StageFormats({ value = initialFormats, change, reason, tournamentId, categoryId, sport = 'badminton' }) {
  const [fit,setFit] = useState(null);
  useEffect(()=>{
    if (!categoryId || reason) return;
    let active=true;
    const timer=setTimeout(()=>schedulingApi.preview(tournamentId,{categoryId,stageFormats:value}).then(r=>{if(active)setFit(r.data);}).catch(()=>{if(active)setFit(null);}),250);
    return ()=>{active=false;clearTimeout(timer);};
  },[categoryId,tournamentId,value,reason]);
  return <div className="space-y-2"><p className="text-xs text-muted-foreground">Each court slot includes briefing, warm-up, play and intervals.</p>
    {reason && <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm" role="status">{reason}</p>}
    {['bracket','knockout'].map(stage => <Stage key={stage} label={stage === 'bracket' ? 'Bracket stage' : 'Knockout stage'} value={value[stage]}
      disabled={Boolean(reason)} sport={sport} change={next => change({...value,[stage]:next})} />)}
    {sport === 'pickleball' && <p className="text-xs text-muted-foreground">Pickleball games are played to 11, 15 or 21, win by 2.</p>}
    {fit && <p role="status" className={`rounded-lg border px-3 py-2 text-sm ${fit.shortMatches ? 'border-amber-500/30 bg-amber-500/10' : 'border-brand-accent/20 bg-brand-accent/5'}`}>{fit.shortMatches ? `This will not fit in the available time: about ${fit.shortMatches} matches (${fit.shortMinutes} court-minutes) short` : `Fits: ${fit.requiredMinutes} required / ${fit.availableMinutes} available court-minutes`}</p>}
  </div>;
}
