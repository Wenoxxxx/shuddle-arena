import { useState } from 'react';
import { toast } from 'sonner';
import { Link } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Checkbox } from '../../components/ui/checkbox';
import { Label } from '../../components/ui/label';
import { Input } from '../../components/ui/input';
import { schedulingApi } from '../../lib/api';
import { sportOf } from '../../lib/sports';
import CourtPlanner from './CourtPlanner';

const SECTION = 'grid content-start gap-3 rounded-lg border border-border p-4';
const HEADING = 'text-sm font-semibold text-foreground';

export default function SchedulingSettings({ tournament }) {
  const saved = tournament.scoringSettings ?? {};
  // Pickleball leaves the credit unset so the server credits one full game at each round's target (11, 15 or 21).
  const pickleball = sportOf(tournament) === 'pickleball';
  const [settings,setSettings] = useState({
    restRequired:saved.restRequired ?? true,youreNextMinutes:saved.youreNextMinutes ?? 30,
    umpireSettings:{ wrongAttemptLimit:5,cooldownMinutes:15,startEarlyMinutes:5,defaultTimerMinutes:5,...saved.umpireSettings },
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
    return <label className="grid gap-1.5 text-sm">{label}<Input type="number" disabled={locked} value={group ? settings[group][key] : settings[key]} onChange={e=>{
      const value=Number(e.target.value);
      setSettings(s=>group ? {...s,[group]:{...s[group],[key]:value}} : {...s,[key]:value});
    }}/></label>;
  }
  return <div className="space-y-5"><CourtPlanner id={tournament._id} version={version} onRestChange={()=>setSettings(s=>({...s,restRequired:false}))}/>
    <Link className="admin-dashboard-link" to={`/organizer/schedule?tournament=${tournament._id}&scheduleTab=courts`}>Manage court links and cancellations <ArrowUpRight size={15} aria-hidden="true" /></Link>
    {locked && <p role="status" className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm">The schedule is published, so these settings are locked.</p>}
    <div className="grid gap-4 md:grid-cols-2">
    <section className={SECTION}><h3 className={HEADING}>Player rest</h3><Label className="cursor-pointer gap-3 font-normal"><Checkbox disabled={locked} checked={settings.restRequired} onCheckedChange={checked=>setSettings({...settings,restRequired:checked})} className="size-5 rounded-md"/>Require one full slot of rest</Label></section>
    <section className={SECTION}><h3 className={HEADING}>Umpire code</h3>{field('Wrong-code attempt limit','wrongAttemptLimit','umpireSettings')}{field('Code cooldown (minutes)','cooldownMinutes','umpireSettings')}</section>
    <section className={SECTION}><h3 className={HEADING}>Reminders</h3>{field('You’re next lead (minutes)','youreNextMinutes')}</section>
    <section className={SECTION}><h3 className={HEADING}>Default timer</h3>{field('No-show window (minutes)','defaultTimerMinutes','umpireSettings')}</section>
    <section className={SECTION}><h3 className={HEADING}>Early start</h3>{field('Early-start window (minutes)','startEarlyMinutes','umpireSettings')}</section>
    <section className={`${SECTION} md:col-span-2`}><h3 className={HEADING}>Walkover point credit per game</h3>{settings.walkoverPointCredit
      ? <>{field('Winner points','winnerPoints','walkoverPointCredit')}{field('Loser points','loserPoints','walkoverPointCredit')}
        {pickleball && <Button variant="outline" size="sm" disabled={locked} onClick={()=>setSettings(s=>({...s,walkoverPointCredit:null}))}>Use one full game</Button>}</>
      : <><p className="text-sm text-muted-foreground">One full game per game needed, at the round's target (for example 11-0 in a game to 11).</p>
        <Button variant="outline" size="sm" disabled={locked} onClick={()=>setSettings(s=>({...s,walkoverPointCredit:{winnerPoints:11,loserPoints:0}}))}>Set a fixed credit</Button></>}</section>
    </div>
    <Button disabled={saving || locked} onClick={save}>Save settings</Button>
  </div>;
}
