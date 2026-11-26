/** Ids from `ids` whose account is gone: hard deleted by a superadmin, or left with status `deleted` by account recovery. */
export async function deletedUserIds(models, ids) {
  const known = ids.filter(Boolean);
  const live = await models.users.find({ _id: { $in: known }, status: { $ne: 'deleted' } }).distinct('_id');
  const liveKeys = new Set(live.map(String));
  return known.filter(userId => !liveKeys.has(String(userId)));
}

/** Filter part that leaves out entries whose every player is deleted. Entries with a remaining partner or guest stay. */
export async function withoutDeletedEntries(models, scope, deletedOnlyWhen = {}) {
  const gone = await deletedUserIds(models, await models.tournament_registrations.distinct('playerIds', scope));
  if (!gone.length) return {};
  return { $nor: [{
    ...deletedOnlyWhen,
    'playerIds.0': { $exists: true },
    playerIds: { $not: { $elemMatch: { $nin: gone } } },
    'guests.0': { $exists: false },
  }] };
}
