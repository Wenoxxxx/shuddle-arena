import { stageRules } from './category-formats.js';
import { manilaDayKey } from './manila-time.js';

const minute = 60000;
const id = String;
export function feeders(match, matches) {
  return matches.filter(other => other.status !== 'bye' && (
    (other.nextMatchId && id(other.nextMatchId) === id(match._id)) ||
    [match.sourceMatchA, match.sourceMatchB].some(source => source && id(source) === id(other._id)) ||
    (other.stage === 'group' && id(other.categoryId) === id(match.categoryId) &&
      (match.sourceQualifierA || match.sourceQualifierB || [match.sourceGroupA, match.sourceGroupB].filter(Boolean).includes(other.groupKey)))
  ));
}

export function planSchedule({ tournament, matches, courts, categories, players, external = [] }, remaining = false) {
  const categoryMap = new Map(categories.map(c => [id(c._id), c]));
  const rest = tournament.scoringSettings?.restRequired !== false;
  const fixed = m => m.scheduledAt && (remaining || tournament.schedulePublishedAt || m.scheduleLocked || ['live','completed','walkover'].includes(m.status));
  const ordered = matches.filter(m => m.status !== 'bye').sort((a,b) =>
    Number(a.stage !== 'group') - Number(b.stage !== 'group') || (a.roundNo ?? 0) - (b.roundNo ?? 0) ||
    (a.position ?? 0) - (b.position ?? 0) || id(a._id).localeCompare(id(b._id)));
  const dependencies = new Map(ordered.map(m => [id(m._id), feeders(m, ordered)]));
  const participants = new Map();
  function possiblePlayers(m, visiting = new Set()) {
    const key = id(m._id);
    if (participants.has(key)) return participants.get(key);
    const people = new Set(players.get(key) ?? []);
    if ((!m.entryA || !m.entryB) && !visiting.has(key)) {
      for (const f of dependencies.get(key) ?? []) {
        for (const p of possiblePlayers(f, new Set([...visiting,key]))) people.add(p);
      }
    }
    participants.set(key, people);
    return people;
  }
  const busy = [], assignments = new Map(), days = new Map();
  const dayFor = date => {
    if (!days.has(date)) days.set(date, { date, availableMinutes: 0, matches: 0, requiredMinutes: 0 });
    return days.get(date);
  };
  const slots = courts.filter(c => c.status === 'active').flatMap(c => c.windows.map(w => {
    dayFor(manilaDayKey(w.startAt)).availableMinutes += (+w.endAt - +w.startAt) / minute;
    return { courtId: c.courtListingId ?? c._id, start: +w.startAt, end: +w.endAt };
  }));
  function occupy(m) {
    busy.push({ start: +m.scheduledAt, end: +m.scheduledEndAt, courtId: id(m.courtId), players: possiblePlayers(m) });
  }
  for (const m of external) if (m.scheduledEndAt) occupy(m);
  for (const m of ordered.filter(fixed)) { assignments.set(id(m._id), m); occupy(m); }
  const pending = ordered.filter(m => !fixed(m));
  let requiredMinutes = 0, shortMinutes = 0, shortMatches = 0;
  const lengths = new Set();
  while (pending.length) {
    let index = pending.findIndex(m => dependencies.get(id(m._id)).every(f => assignments.has(id(f._id))));
    if (index < 0) index = 0;
    const [m] = pending.splice(index, 1);
    const duration = stageRules(categoryMap.get(id(m.categoryId)), tournament, m).slotMinutes * minute;
    const parents = dependencies.get(id(m._id)).map(f => assignments.get(id(f._id)));
    // Feeder buffer: a match starts at least one of its own slots after its latest feeder ends.
    const feederEnd = parents.some(f => !f?.scheduledEndAt) ? Infinity : Math.max(0, ...parents.map(f => +f.scheduledEndAt));
    const earliest = Number.isFinite(feederEnd) && parents.length ? feederEnd + duration : feederEnd;
    const children = ordered.filter(other => fixed(other) && dependencies.get(id(other._id)).some(f => id(f._id) === id(m._id)));
    const latestEnd = Math.min(Infinity,...children.map(child => +child.scheduledAt));
    const people = possiblePlayers(m);
    let best;
    for (const slot of slots) {
      let start = Math.max(slot.start, earliest);
      while (start + duration <= Math.min(slot.end,latestEnd) && (!best || start < best.start)) {
        let next = start;
        for (const b of busy) {
          const shared = [...people].some(p => b.players.has(p));
          if (!shared && id(slot.courtId) !== b.courtId) continue;
          const gapAfter = shared && rest ? b.end - b.start : 0;
          const gapBefore = shared && rest ? duration : 0;
          if (start < b.end + gapAfter && start + duration + gapBefore > b.start) next = Math.max(next, b.end + gapAfter);
        }
        if (next === start) { best = { ...slot, start }; break; }
        start = next;
      }
    }
    const assignment = best ? { ...m, courtId: best.courtId, scheduledAt: new Date(best.start), scheduledEndAt: new Date(best.start + duration), unscheduledReason: null }
      : { ...m, courtId: null, scheduledAt: null, scheduledEndAt: null, unscheduledReason: Number.isFinite(earliest) ? 'No court window fits the slot and player availability.' : 'A feeder match is unscheduled.' };
    if (best) occupy(assignment);
    assignments.set(id(m._id), assignment);
  }
  for (const m of assignments.values()) {
    const length = stageRules(categoryMap.get(id(m.categoryId)), tournament, m).slotMinutes;
    lengths.add(length);
    requiredMinutes += length;
    if (!m.scheduledAt) { shortMinutes += length; shortMatches++; }
    else { const day = dayFor(manilaDayKey(m.scheduledAt)); day.matches++; day.requiredMinutes += length; }
  }
  return { assignments: [...assignments.values()], days: [...days.values()].sort((a,b) => a.date.localeCompare(b.date)), lengths: [...lengths],
    requiredMinutes, availableMinutes: [...days.values()].reduce((sum,d) => sum+d.availableMinutes,0), shortMinutes, shortMatches };
}
