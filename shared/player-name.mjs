export const NAME_SUFFIXES = ['Jr.', 'Sr.', 'II', 'III', 'IV', 'V'];

export function playerName(profile) {
  return [profile?.firstName, profile?.lastName, profile?.suffix].filter(Boolean).join(' ');
}

export function rosterName(profile) {
  const initial = profile?.middleInitial?.match(/[a-z]/i)?.[0];
  const given = [profile?.firstName, initial && `${initial.toUpperCase()}.`, profile?.suffix].filter(Boolean).join(' ');
  return [profile?.lastName, given].filter(Boolean).join(', ');
}

export function comparePlayerNames(left = {}, right = {}) {
  return (left.lastName ?? '').localeCompare(right.lastName ?? '') || (left.firstName ?? '').localeCompare(right.firstName ?? '');
}
