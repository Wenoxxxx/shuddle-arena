import { useState } from 'react';
import { toast } from 'sonner';
import { Link } from 'react-router-dom';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/input';
import { schedulingApi } from '../../lib/api';
import { sportOf } from '../../lib/sports';
import CourtPlanner from './CourtPlanner';

export default function SchedulingSettings({ tournament }) {
  const saved = tournament.scoringSettings ?? {};
  // Pickleball leaves the credit unset so the server credits one full game at each round's target (11, 15 or 21).
  const pickleball = sportOf(tournament) === 'pickleball';
  const [settings,setSettings] = useState({
    restRequired:saved.restRequired ?? true,youreNextMinutes:saved.youreNextMinutes ?? 30,
    umpireSettings:{ wrongAttemptLimit:5,cooldownMinutes:15,startEarlyMinutes:5,...saved.umpireSettings },
    walkoverPointCredit:saved.walkoverPointCredit ?? (pickleball ? null : {winnerPoints:21,loserPoints:0}),
  });
  const [saving,setSaving] = useState(false), [version,setVersion] = useState(0);
  const locked = Boolean(tournament.schedulePublishedAt);
  async function save() {
    setSaving(true);
    try { await schedulingApi.saveSettings(tournament._id,settings); setVersion(v=>v+1); toast.success('Schedule settings saved'); }
    catch(error) { toast.error(error.message); } finally { setSaving(false); }
  }
  function field(label,key,group) {
    return <label className="grid gap-1 text-sm">{label}<Input type="number" disabled={locked} value={group ? settings[group][key] : settings[key]} onChange={e=>{
      const value=Number(e.target.value);
      setSettings(s=>group ? {...s,[group]:{...s[group],[key]:value}} : {...s,[key]:value});
    }}/></label>;
  }
  return <div className="space-y-5"><CourtPlanner id={tournament._id} version={version} onRestChange={()=>setSettings(s=>({...s,restRequired:false}))}/>
    <Link className="text-sm underline" to={`/organizer/schedule?tournament=${tournament._id}&scheduleTab=courts`}>Manage court links and cancellations</Link>
    <section><h3>Player rest</h3><label><input disabled={locked} type="checkbox" checked={settings.restRequired} onChange={e=>setSettings({...settings,restRequired:e.target.checked})}/> Require one full slot of rest</label></section>
    <section><h3>Umpire code</h3>{field('Wrong-code attempt limit','wrongAttemptLimit','umpireSettings')}{field('Code cooldown (minutes)','cooldownMinutes','umpireSettings')}</section>
    <section><h3>Reminders</h3>{field('You’re next lead (minutes)','youreNextMinutes')}</section>
    <section><h3>Early start</h3>{field('Early-start window (minutes)','startEarlyMinutes','umpireSettings')}</section>
    <section><h3>Walkover point credit per game</h3>{settings.walkoverPointCredit
      ? <>{field('Winner points','winnerPoints','walkoverPointCredit')}{field('Loser points','loserPoints','walkoverPointCredit')}
        {pickleball && <Button variant="outline" size="sm" disabled={locked} onClick={()=>setSettings(s=>({...s,walkoverPointCredit:null}))}>Use one full game</Button>}</>
      : <><p className="text-sm">One full game per game needed, at the round's target (for example 11-0 in a game to 11).</p>
        <Button variant="outline" size="sm" disabled={locked} onClick={()=>setSettings(s=>({...s,walkoverPointCredit:{winnerPoints:11,loserPoints:0}}))}>Set a fixed credit</Button></>}</section>
    <Button disabled={saving || locked} onClick={save}>Save settings</Button>
  </div>;
}
