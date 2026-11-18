import { useState } from 'react';
import { toast } from 'sonner';
import { Link } from 'react-router-dom';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/input';
import { schedulingApi } from '../../lib/api';

const DEFAULTS = {
  pointsPerGame: 21, winBy: 2, cap: 30, gamesPerMatch: 3,
  roundOverrides: [],
  matchDurationMinutes: { oneGame: 30, bestOfThree: 75 },
  gaps: { coinTossBriefing: 5, warmUp: 5, interval: 2, changeOfEnds: 1 },
  minimumRestMinutes: 30, youreNextMinutes: 30,
  umpireSettings: { wrongAttemptLimit: 5, cooldownMinutes: 15, startEarlyMinutes: 5 },
  walkoverPointCredit: { winnerPoints: 21, loserPoints: 0 },
  courtsUsed: null,
};
const fields = [
  ['pointsPerGame', 'Points per game'], ['winBy', 'Win-by margin'], ['cap', 'Point cap'],
  ['matchDurationMinutes.oneGame', 'One-game duration estimate (minutes)'],
  ['matchDurationMinutes.bestOfThree', 'Best-of-three duration estimate (minutes)'],
  ['gaps.coinTossBriefing', 'Coin toss and briefing gap (minutes)'],
  ['gaps.warmUp', 'Warm-up gap (minutes)'], ['gaps.interval', 'Interval gap (minutes)'],
  ['gaps.changeOfEnds', 'Change-of-ends gap (minutes)'],
  ['minimumRestMinutes', 'Minimum player rest (minutes)'],
  ['youreNextMinutes', '“You’re next” reminder lead (minutes)'],
  ['umpireSettings.wrongAttemptLimit', 'Wrong-code attempts before lock'],
  ['umpireSettings.cooldownMinutes', 'Umpire code cool-down (minutes)'],
  ['umpireSettings.startEarlyMinutes', 'Match start early window (minutes)'],
];
const get = (object, path) => path.split('.').reduce((value, key) => value?.[key], object);
const set = (object, path, value) => {
  const keys = path.split('.');
  const next = structuredClone(object);
  let target = next;
  for (const key of keys.slice(0, -1)) target = target[key];
  target[keys.at(-1)] = value;
  return next;
};

export default function SchedulingSettings({ tournament }) {
  const [settings, setSettings] = useState(() => ({
    ...DEFAULTS, ...tournament.scoringSettings,
    matchDurationMinutes: { ...DEFAULTS.matchDurationMinutes, ...tournament.scoringSettings?.matchDurationMinutes },
    gaps: { ...DEFAULTS.gaps, ...tournament.scoringSettings?.gaps },
    umpireSettings: { ...DEFAULTS.umpireSettings, ...tournament.scoringSettings?.umpireSettings },
    walkoverPointCredit: tournament.scoringSettings?.walkoverPointCredit ?? DEFAULTS.walkoverPointCredit,
  }));
  const [saving, setSaving] = useState(false);
  const locked = Boolean(tournament.schedulePublishedAt);

  async function save() {
    setSaving(true);
    try {
      await schedulingApi.saveSettings(tournament._id, settings);
      toast.success('Scoring and schedule settings saved');
    } catch (error) { toast.error(error.message); }
    finally { setSaving(false); }
  }

  return <div className="space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="text-sm text-muted-foreground">Default rules apply unless a round override matches its round label.</p>
      <Link className="text-sm font-medium text-brand-accent hover:underline"
        to={`/organizer/schedule?tournament=${encodeURIComponent(tournament._id)}&scheduleTab=courts`}>Manage courts and schedule</Link>
    </div>
    <div className="grid gap-3 sm:grid-cols-2">
      {fields.map(([path, label]) => <label key={path} className="grid min-w-0 gap-1.5 text-sm font-medium text-foreground">
        {label}
        <Input type="number" min={path === 'minimumRestMinutes' || path === 'youreNextMinutes' || path.startsWith('gaps.') || path === 'umpireSettings.startEarlyMinutes' ? 0 : 1}
          value={get(settings, path)} disabled={locked}
          onChange={event => setSettings(current => set(current, path, Number(event.target.value)))} />
      </label>)}
      <label className="grid min-w-0 gap-1.5 text-sm font-medium text-foreground">
        Courts used for schedule
        <Input type="number" min="1" max="50" placeholder="All active courts" value={settings.courtsUsed ?? ''} disabled={locked}
          onChange={event => setSettings(current => ({ ...current, courtsUsed: event.target.value === '' ? null : Number(event.target.value) }))} />
      </label>
      <label className="grid min-w-0 gap-1.5 text-sm font-medium text-foreground">
        Games per match
        <select value={settings.gamesPerMatch} disabled={locked}
          className="h-10 min-w-0 rounded-lg border border-border bg-background px-3 text-sm"
          onChange={event => setSettings(current => ({ ...current, gamesPerMatch: Number(event.target.value) }))}>
          <option value={1}>1 game</option><option value={3}>Best of 3</option>
        </select>
      </label>
    </div>
    <section className="space-y-3 rounded-lg border border-border p-3">
      <h3 className="text-sm font-semibold text-foreground">Walkover point credit (per game needed to win)</h3>
      {settings.walkoverPointCredit && <div className="grid gap-3 sm:grid-cols-2">
        {['winnerPoints', 'loserPoints'].map(field => <label key={field} className="grid gap-1.5 text-sm font-medium text-foreground">
          {field === 'winnerPoints' ? 'Winner points per game' : 'Loser points per game'}
          <Input type="number" min="0" max="200" disabled={locked} value={settings.walkoverPointCredit[field]}
            onChange={event => setSettings(current => ({
              ...current,
              walkoverPointCredit: { ...current.walkoverPointCredit, [field]: Number(event.target.value) },
            }))} />
        </label>)}
      </div>}
      <p className="text-xs text-muted-foreground">Default 21-0 per game. In a best-of-3 match a walkover counts as 42-0 and 2 games to 0 in the standings. Double defaults give no points to either side.</p>
    </section>
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-foreground">Round overrides</h3>
        <Button size="sm" variant="outline" disabled={locked} onClick={() => setSettings(current => ({
          ...current,
          roundOverrides: [...current.roundOverrides, {
            round: '', pointsPerGame: current.pointsPerGame, winBy: current.winBy,
            cap: current.cap, gamesPerMatch: current.gamesPerMatch,
          }],
        }))}>Add round override</Button>
      </div>
      {settings.roundOverrides.map((override, index) => <div key={index} className="grid min-w-0 gap-2 rounded-lg border border-border p-3 sm:grid-cols-5">
        <Input aria-label="Round label" placeholder="Final" value={override.round} disabled={locked}
          onChange={event => setSettings(current => ({ ...current, roundOverrides: current.roundOverrides.map((item, i) => i === index ? { ...item, round: event.target.value } : item) }))} />
        {['pointsPerGame', 'winBy', 'cap'].map(field => <Input key={field} aria-label={field} type="number" min="1"
          value={override[field]} disabled={locked} onChange={event => setSettings(current => ({
            ...current, roundOverrides: current.roundOverrides.map((item, i) => i === index ? { ...item, [field]: Number(event.target.value) } : item),
          }))} />)}
        <div className="flex items-center gap-2">
          <select aria-label="Override games per match" value={override.gamesPerMatch} disabled={locked}
            className="h-10 min-w-0 flex-1 rounded-lg border border-border bg-background px-3 text-sm"
            onChange={event => setSettings(current => ({ ...current, roundOverrides: current.roundOverrides.map((item, i) => i === index ? { ...item, gamesPerMatch: Number(event.target.value) } : item) }))}>
            <option value={1}>1 game</option><option value={3}>Best of 3</option>
          </select>
          <Button size="sm" variant="link" disabled={locked} onClick={() => setSettings(current => ({
            ...current, roundOverrides: current.roundOverrides.filter((_, i) => i !== index),
          }))}>Remove</Button>
        </div>
      </div>)}
    </section>
    {locked ? <p className="text-sm text-muted-foreground">Published schedule locks scoring and duration settings.</p>
      : <Button disabled={saving} onClick={save}>{saving ? 'Saving…' : 'Save settings'}</Button>}
  </div>;
}
