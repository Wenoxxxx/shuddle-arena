import { manilaDateTime, manilaDayKey } from './manila-time.js';
import { oneGame, stageRules } from './category-formats.js';
import { sportOf } from './sports.js';
import { planSchedule } from './schedule-plan.js';

const dayMs = 86400000;
const timeOf = date => new Date(+date + 8 * 3600000).toISOString().slice(11,16);
export const followingDay = date => manilaDayKey(new Date(+manilaDateTime(date, '00:00') + dayMs));

export function plannerDays({ courts, tournament }) {
  const days = [];
  if (!tournament.startsAt || !tournament.endsAt) return days;
  for (let date = manilaDayKey(tournament.startsAt); date <= manilaDayKey(tournament.endsAt); date = followingDay(date)) {
    const windows = courts.map(c => c.windows.filter(w => manilaDayKey(w.startAt) === date).sort((a,b) => +a.startAt - +b.startAt)).filter(w => w.length);
    const first = windows[0] ?? [];
    const gaps = first.slice(1).map((w, i) => [first[i].endAt, w.startAt]);
    days.push({ date, count: windows.length, startTime: first.length ? timeOf(first[0].startAt) : '08:00',
      endTime: first.length ? timeOf(first.at(-1).endAt) : '17:00',
      lunchStart: gaps.length > 0 ? timeOf(gaps[0][0]) : '', lunchEnd: gaps.length > 0 ? timeOf(gaps[0][1]) : '',
      dinnerStart: gaps.length > 1 ? timeOf(gaps.at(-1)[0]) : '', dinnerEnd: gaps.length > 1 ? timeOf(gaps.at(-1)[1]) : '' });
  }
  return days;
}

export function changeDay(courts, day) {
  const from = time => manilaDateTime(day.date, time);
  const windows = [{ startAt: from(day.startTime), endAt: from(day.endTime) }];
  for (const [start, end] of [[day.lunchStart, day.lunchEnd], [day.dinnerStart, day.dinnerEnd]]) {
    if (!start || !end) continue;
    const splitAt = windows.findIndex(w => w.startAt < from(start) && from(end) < w.endAt);
    if (splitAt < 0) continue;
    const [window] = windows.splice(splitAt, 1);
    windows.push({ startAt: window.startAt, endAt: from(start) }, { startAt: from(end), endAt: window.endAt });
  }
  windows.sort((a, b) => +a.startAt - +b.startAt);
  const hasDay = c => c.windows.some(w => manilaDayKey(w.startAt) === day.date);
  const ordered = [...courts].sort((a,b) => Number(hasDay(b)) - Number(hasDay(a)));
  const result = ordered.map((court,index) => ({ ...court, windows: [
    ...court.windows.filter(w => manilaDayKey(w.startAt) !== day.date), ...(index < day.count ? windows : []),
  ].sort((a,b) => +a.startAt - +b.startAt) }));
  for (let i = ordered.length; i < day.count; i++) result.push({
    _id: 'new-' + i, name: 'Court ' + (i + 1), windows, status: 'active',
  });
  return result;
}

export function fitOptions(input) {
  const { assignments, ...fit } = planSchedule(input);
  const days = plannerDays(input), options = [];
  const fixed = input.matches.filter(m => m.scheduledAt && (m.scheduleLocked || input.tournament.schedulePublishedAt || ['live','completed','walkover'].includes(m.status)));
  const check = (key, label, change, next) => {
    if (change.day && fixed.some(m => !next.courts.some(c => String(c.courtListingId ?? c._id) === String(m.courtId) && c.windows.some(w => +w.startAt <= +m.scheduledAt && +w.endAt >= +m.scheduledEndAt)))) return;
    const after = planSchedule(next);
    if (after.shortMinutes < fit.shortMinutes && after.shortMatches <= fit.shortMatches) options.push({
      key, label, change, gained: fit.shortMatches - after.shortMatches, shortMinutes: after.shortMinutes, shortMatches: after.shortMatches,
    });
  };
  if (fit.shortMatches) {
    const toMin = time => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
    const toClock = mins => String(Math.floor(mins / 60)).padStart(2, '0') + ':' + String(mins % 60).padStart(2, '0');
    const dayOption = (key,label,day) => check(key,label,{ day },{ ...input,courts: changeDay(input.courts,day) });
    for (const day of days) {
      if (day.count < 100) dayOption('court-' + day.date, 'Add one court on ' + day.date, { ...day,count: day.count+1 });
      const [h,m] = day.endTime.split(':').map(Number);
      if (day.count && h < 23) {
        const endTime = String(h+1).padStart(2,'0') + ':' + String(m).padStart(2,'0');
        dayOption('extend-' + day.date, 'Extend ' + day.date + ' to ' + endTime, { ...day,endTime });
      }
      for (const [prefix, label] of [['lunch', 'lunch'], ['dinner', 'dinner']]) {
        const start = day[prefix + 'Start'], end = day[prefix + 'End'];
        if (!start || !end) continue;
        dayOption(`break-${prefix}-` + day.date, `Remove ${label} break on ` + day.date,
          { ...day, [prefix + 'Start']: '', [prefix + 'End']: '' });
        if (toMin(end) - toMin(start) > 30) {
          const shortEnd = toClock(toMin(start) + 30);
          dayOption(`shorten-${prefix}-` + day.date, `Shorten ${label} break on ` + day.date + ' to 30 min',
            { ...day, [prefix + 'End']: shortEnd });
        }
      }
    }
    if (days.length) {
      // New days copy the previous day's settings (last day with courts, else the last day).
      const source = [...days].reverse().find(d => d.count) ?? days.at(-1);
      const last = days.at(-1), date = followingDay(last.date);
      dayOption('day-' + date, 'Add tournament day ' + date, { ...source, date, count: source.count || 1 });
    }
    for (const c of input.categories) {
      // One game to 31 is a badminton format; pickleball keeps its 11/15/21 games.
      if (input.tournament.schedulePublishedAt || input.started?.has(String(c._id)) || sportOf(input.tournament) === 'pickleball') continue;
      const formats = { bracket: oneGame, knockout: stageRules(c,input.tournament,{stage:'knockout'}) };
      check('format-' + c._id, 'Switch ' + [c.gender,c.type,c.levelLabel,c.ageGroup].filter(Boolean).join(' ') + ' bracket to One game to 31 (20 min)',{ categoryId: String(c._id), formats },
        { ...input,categories: input.categories.map(item => item === c ? { ...c,legacyRoundFormats:[],stageFormats: formats } : item) });
    }
    if (input.tournament.scoringSettings?.restRequired !== false) check('rest','Allow back-to-back matches for this tournament',{ restRequired: false },
      { ...input,tournament: { ...input.tournament,scoringSettings: { ...input.tournament.scoringSettings,restRequired: false } } });
  }
  return { ...fit, days: days.map(day => ({ ...day, ...fit.days.find(d => d.date === day.date) })), options,
    revision: input.tournament.scheduleRevision ?? 0, unscheduled: assignments.filter(m => !m.scheduledAt).map(m => ({ id:m._id,round:m.round,number:m.matchNumber,reason:m.unscheduledReason })) };
}
