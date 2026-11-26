const dayStart = value => { const date = new Date(value); return new Date(date.getFullYear(), date.getMonth(), date.getDate()); };

/** "Today", "Yesterday" or a short local date. */
export function dayLabel(value, now = new Date()) {
  const days = Math.round((dayStart(now) - dayStart(value)) / 86400000);
  if (days === 0) return 'Today';
  if (days === 1) return 'Yesterday';
  return new Date(value).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

/**
 * Newest-first audit entries as [{ day, rows }]. Neighbouring entries with the same actor, action
 * and reason on one day merge into a row with a count, up to maxRows rows overall.
 */
export function groupActivity(entries, { maxRows = 6, now = new Date() } = {}) {
  const groups = [];
  let total = 0;
  for (const entry of entries) {
    const day = dayLabel(entry.createdAt, now);
    const group = groups.at(-1);
    const last = group?.day === day ? group.rows.at(-1) : null;
    // Entries without an actor id are unrelated system events, so they never merge.
    if (last && entry.actorId && ['actorId', 'action', 'reason'].every(key => last.entry[key] === entry[key])) {
      last.count += 1;
      continue;
    }
    if (total === maxRows) break;
    total += 1;
    const row = { entry, count: 1 };
    if (group?.day === day) group.rows.push(row);
    else groups.push({ day, rows: [row] });
  }
  return groups;
}
