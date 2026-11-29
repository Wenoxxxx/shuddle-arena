import { tournamentAccess } from '../../middleware/authorization.js';
import { fail, sameId } from '../../utils/http.js';
import { stageRules } from '../category-formats.js';
import { afterRecalculation, recalculateCategory, resultSettings } from '../results.js';
import { pickleballEngine, pickleballOneGame, sportOf } from '../sports.js';
import { addScoreEvent, sequenceFilter } from '../umpires.js';

// 'live' only remains on matches started under the retired live scoring; they take a result like scheduled ones.
const OPEN_STATUSES = ['scheduled', 'live'];

/** Format a result is checked against: the organizer's pick, then the one stored with the result, then the stage format. */
export function resultFormat(category, tournament, match, picked) {
  const chosen = picked ?? (match.resultEntry?.pointsPerGame
    ? { pointsPerGame: match.resultEntry.pointsPerGame, gamesPerMatch: match.resultEntry.gamesPerMatch }
    : null);
  if (chosen) return { ...chosen, winBy: 2, cap: pickleballOneGame.cap };
  const stage = stageRules(category, tournament, match);
  return { pointsPerGame: stage.pointsPerGame, winBy: stage.winBy ?? 2, cap: stage.cap, gamesPerMatch: stage.gamesPerMatch };
}

/** Pickleball results entered once after the match by an organizer (or a superadmin), with later edits. */
export function createPickleballResultsService(models, connection, { now = () => new Date() } = {}) {
  async function record(user, tournamentId, matchId, input, { edit = false } = {}) {
    const tournament = await tournamentAccess(models, user, tournamentId);
    const engine = pickleballEngine(tournament);
    if (!engine) fail(409, 'CONFLICT', `${sportOf(tournament)} results are recorded by the court umpire`);
    if (tournament.resultsLockedAt) fail(409, 'RESULTS_LOCKED', 'Tournament results are locked');
    const match = await models.matches.findOne({ _id: matchId, tournamentId }).lean();
    if (!match) fail(404, 'NOT_FOUND', 'Match not found');
    if (!match.entryA || !match.entryB) fail(409, 'CONFLICT', 'Both sides must be known before recording a result');
    if (edit && match.status !== 'completed') fail(409, 'CONFLICT', 'Only a completed match can be edited');
    if (!edit && match.status === 'completed') fail(409, 'RESULT_EXISTS', 'This match already has a result. Edit it instead.');
    if (!edit && !OPEN_STATUSES.includes(match.status)) fail(409, 'CONFLICT', `A ${match.status} match cannot take a result`);

    const category = await models.tournament_categories.findById(match.categoryId).lean();
    const format = resultFormat(category, tournament, match, input.format);
    const settings = { ...format, roundOverrides: [], walkoverPointCredit: resultSettings(tournament).walkoverPointCredit };
    let winnerSide = input.winnerSide ?? null;
    if (input.outcomeType === 'NORMAL') {
      ({ winnerSide } = engine.validateNormalResult(input.games, settings, match.round));
    } else if (input.games.length > format.gamesPerMatch) {
      fail(422, 'VALIDATION_ERROR', `Best of ${format.gamesPerMatch} has at most ${format.gamesPerMatch} games`);
    }
    const games = input.outcomeType === 'WALKOVER' ? [] : input.games;
    const result = engine.buildMatchResult({
      match, outcomeType: input.outcomeType, winnerSide, scoreState: { games },
      settings, round: match.round, reason: input.outcomeType === 'NORMAL' ? '' : input.notes ?? '',
    });
    const at = now();
    const resultEntry = {
      pointsPerGame: format.pointsPerGame, gamesPerMatch: format.gamesPerMatch,
      courtLabel: input.courtLabel ?? '', refereeName: input.refereeName ?? '', notes: input.notes ?? '',
      enteredBy: edit ? match.resultEntry?.enteredBy ?? user._id : user._id,
      enteredAt: edit ? match.resultEntry?.enteredAt ?? match.completedAt ?? at : at,
      editedBy: edit ? user._id : null, editedAt: edit ? at : null,
    };
    const after = {
      status: 'completed', outcomeType: input.outcomeType, score: result.score,
      winnerRegistrationId: result.winnerRegistrationId, loserRegistrationId: result.loserRegistrationId,
      resultStats: result.resultStats, resultEntry, corrected: edit || Boolean(match.corrected),
      defaultDueAt: null, defaultAbsentSide: null,
      ...(edit ? {} : { completedAt: at }),
    };

    let recalculation = null;
    const updated = await connection.transaction(async session => {
      // The status and sequence guards make a repeated submit (double click, second tab) fail instead of saving twice.
      const changed = await models.matches.findOneAndUpdate(
        { _id: match._id, status: edit ? 'completed' : { $in: OPEN_STATUSES }, ...sequenceFilter(input.expectedSequence) },
        { $set: after, $unset: { scoreState: '' }, $inc: { scoreSequence: 1 } },
        { new: true, runValidators: true, session },
      );
      if (!changed) fail(409, 'OUT_OF_ORDER', 'This match changed since you opened it. Reload and try again.');
      await addScoreEvent(models, session, {
        match: changed, sequence: input.expectedSequence + 1, actorId: user._id,
        action: edit ? 'correction' : input.outcomeType === 'NORMAL' ? 'completed' : input.outcomeType.toLowerCase(),
        before: { status: match.status, score: match.score ?? null, winnerRegistrationId: match.winnerRegistrationId ?? null },
        after: { status: 'completed', score: after.score, winnerRegistrationId: after.winnerRegistrationId },
      });
      recalculation = await recalculateCategory(models, session, match.categoryId, {
        mode: edit ? (input.resetDownstream ? 'reset' : 'block') : 'skip', actorId: user._id, at,
      });
      return changed;
    });
    const conflicts = await afterRecalculation(models, recalculation);
    return {
      _id: updated._id, status: updated.status, score: updated.score,
      winnerRegistrationId: updated.winnerRegistrationId, resultEntry: updated.resultEntry,
      match: {
        id: updated._id, status: updated.status, outcomeType: updated.outcomeType,
        scores: (updated.score?.sets ?? []).map(({ a, b }) => ({ a, b })),
        winnerSide: [updated.entryA, updated.entryB].findIndex(entryId => sameId(entryId, updated.winnerRegistrationId)),
        scoreSequence: updated.scoreSequence, completedAt: updated.completedAt, corrected: updated.corrected,
      },
      resetMatches: recalculation?.reset ?? [],
      categoryCompleted: Boolean(recalculation?.completed),
      conflicts,
    };
  }

  return {
    record: (user, tournamentId, matchId, input) => record(user, tournamentId, matchId, input),
    edit: (user, tournamentId, matchId, input) => record(user, tournamentId, matchId, input, { edit: true }),
  };
}
