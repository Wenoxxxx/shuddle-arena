/** Team names are not case-sensitive (new-changes.md Part 2): one normalized key per team. */
export function normalizeTeamKey(name) {
  const key = String(name ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
  if (!key || key === 'none') return null;
  return key;
}

/** Most common stored spelling for a team key across profiles and entries. */
export async function canonicalTeamSpelling(models, key) {
  if (!key) return null;
  const [profiles, entries] = await Promise.all([
    models.users.aggregate([
      { $match: { 'profile.teamKey': key } },
      { $group: { _id: '$profile.team', count: { $sum: 1 } } },
      { $sort: { count: -1 } },
      { $limit: 1 },
    ]),
    models.tournament_registrations.aggregate([
      { $match: { teamKey: key } },
      { $group: { _id: '$teamName', count: { $sum: 1 } } },
      { $sort: { count: -1 } },
      { $limit: 1 },
    ]),
  ]);
  const best = [...profiles, ...entries].sort((a, b) => b.count - a.count)[0];
  const spelling = String(best?._id ?? '').trim();
  return spelling && spelling.toLowerCase() !== 'none' ? spelling : null;
}

/** Trimmed name plus its key; saving a name whose key exists reuses the stored spelling. */
export async function resolveTeam(models, raw) {
  const trimmed = String(raw ?? '').trim();
  const key = normalizeTeamKey(trimmed);
  if (!key) return { team: trimmed, teamKey: null };
  const canonical = await canonicalTeamSpelling(models, key);
  return { team: canonical ?? trimmed, teamKey: key };
}
