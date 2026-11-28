import { entryDisplayParts } from '../../services/entries.js';
import { idOf } from '../core.js';

/**
 * Display name, team and players of tournament entries, built with the same helper the draw and results
 * services use, so derived labels and placement names read exactly as the stored snapshots did.
 */
export async function entryNames(ctx, registrationIds) {
  const ids = [...new Set(registrationIds.filter(Boolean).map(String))];
  if (!ids.length) return new Map();
  const { models } = ctx.layer;
  const registrations = await models.tournament_registrations.find({ _id: { $in: ids } })
    .select('_id playerIds guests teamName').session(ctx.session ?? null).lean();
  const playerIds = [...new Set(registrations.flatMap(entry => (entry.playerIds ?? []).map(String)))];
  const users = playerIds.length
    ? await models.users.find({ _id: { $in: playerIds } }).select('_id profile.firstName profile.lastName profile.suffix profile.team').session(ctx.session ?? null).lean()
    : [];
  const usersById = new Map(users.map(user => [String(user._id), user]));
  return new Map(registrations.map(entry => {
    const display = entryDisplayParts(entry, usersById);
    return [idOf(entry._id), { name: display.name, team: display.team, playerIds: entry.playerIds ?? [] }];
  }));
}
