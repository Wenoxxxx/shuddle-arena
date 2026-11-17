// Tournament editions. A tournament may name its previous edition; all linked
// editions share a seriesId (the first edition's id) and get an edition number.
// The previous edition's stored champions mark the defending champion of the
// matching category in the next draw.

import { fail, sameId } from '../utils/http.js';
import { tournamentAccess } from '../middleware/authorization.js';
import { recordActivity } from './activity.js';
import { championKey } from './standings.js';

const norm = value => String(value ?? '').trim().toLowerCase();
export const sameCategoryShape = (left, right) => left.type === right.type && left.gender === right.gender
  && norm(left.ageGroup) === norm(right.ageGroup) && norm(left.levelLabel) === norm(right.levelLabel);

/** Champion player keys of the previous edition's matching category, or null. */
export async function defendingChampionKey(models, tournament, category, session) {
  if (!tournament?.previousEditionId) return null;
  const previous = await models.tournament_categories.find({
    tournamentId: tournament.previousEditionId, 'results.championRegistrationId': { $ne: null },
  }).session(session ?? null).lean();
  const match = previous.find(item => sameCategoryShape(item, category));
  return match?.results?.championPlayerIds?.length ? championKey(match.results.championPlayerIds) : null;
}

export function createEditionsService(models) {
  return {
    /** Link (or unlink with null) the previous edition. Locked once any draw of this tournament is locked. */
    link: async (user, tournamentId, { previousEditionId }) => {
      const tournament = await tournamentAccess(models, user, tournamentId);
      if (await models.tournament_categories.exists({ tournamentId, drawStatus: 'locked' })) {
        fail(409, 'CONFLICT', 'The previous edition cannot change after a draw is locked');
      }
      let set = { previousEditionId: null, seriesId: tournament._id, editionNumber: 1 };
      if (previousEditionId) {
        if (sameId(previousEditionId, tournamentId)) fail(422, 'VALIDATION_ERROR', 'A tournament cannot be its own previous edition');
        const previous = await tournamentAccess(models, user, previousEditionId);
        if (previous.status !== 'completed') fail(409, 'CONFLICT', 'Link a completed tournament as the previous edition');
        if (sameId(previous.seriesId ?? previous._id, tournament.seriesId ?? tournament._id)) {
          fail(409, 'CONFLICT', 'This link would create a loop between editions');
        }
        set = {
          previousEditionId: previous._id,
          seriesId: previous.seriesId ?? previous._id,
          editionNumber: (previous.editionNumber ?? 1) + 1,
        };
      }
      const before = { previousEditionId: tournament.previousEditionId ?? null, seriesId: tournament.seriesId ?? null };
      await models.tournaments.updateOne({ _id: tournament._id }, { $set: set });
      recordActivity(models, {
        actorId: user._id, targetId: tournament._id, targetType: 'tournament', action: 'tournament_edition_linked',
        before: JSON.stringify(before), after: JSON.stringify(set),
      });
      return set;
    },
  };
}
