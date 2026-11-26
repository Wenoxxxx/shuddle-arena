export function formatNextSide(side) {
  if (typeof side === 'string') return side;
  if (Array.isArray(side?.rosterNames) && side.rosterNames.length) return side.rosterNames.join(' / ');
  if (Array.isArray(side?.names) && side.names.length) return side.names.join(' / ');
  return 'TBD';
}

export function getNextMatch(allMatches, current) {
  if (!current?.scheduledAt || !current?.court) return null;
  const currentTime = +new Date(current.scheduledAt);
  if (!Number.isFinite(currentTime)) return null;
  let next = null;
  for (const candidate of allMatches ?? []) {
    if (candidate === current) continue;
    if ((candidate.court ?? '') !== (current.court ?? '')) continue;
    const time = candidate?.scheduledAt ? +new Date(candidate.scheduledAt) : NaN;
    if (!Number.isFinite(time) || time <= currentTime) continue;
    if (!next || time < +new Date(next.scheduledAt)) next = candidate;
  }
  return next;
}
