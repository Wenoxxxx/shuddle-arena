import * as badminton from './scoring.js';
import * as pickleball from './pickleball/scoring.js';
import { fail } from '../utils/http.js';

export const SPORTS = Object.freeze(['badminton', 'pickleball']);
// shortcut: cap 99 stands in for "no cap" because stage formats require an int cap; upgrade if formats allow null caps.
export const pickleballOneGame = Object.freeze({ pointsPerGame: 11, winBy: 2, cap: 99, gamesPerMatch: 1, slotMinutes: 20 });

/** Tournament sport; documents created before the field existed are badminton. */
export const sportOf = tournament => tournament?.sport ?? 'badminton';

/** Sport an organizer creates tournaments for; organizers approved before the field existed are badminton. */
export const organizerSportOf = user => user?.organizerSport ?? 'badminton';

/** Badminton is scored point by point by the umpire; pickleball results are entered once after the match. */
export const hasLiveScoring = tournament => sportOf(tournament) !== 'pickleball';

/** Rejects live-scoring actions (start, coin toss, points, undo...) for sports scored after the match. */
export function assertLiveScoring(tournament) {
  if (!hasLiveScoring(tournament)) {
    fail(409, 'LIVE_SCORING_DISABLED', 'Pickleball matches are not scored live. Enter the final result after the match.');
  }
}

/** Default stage formats for a new category of this tournament's sport, or null to keep the badminton default. */
export const defaultStageFormats = tournament => sportOf(tournament) === 'pickleball'
  ? { bracket: pickleballOneGame, knockout: pickleballOneGame }
  : null;

/** Rejects pickleball stage formats that are not 11, 15 or 21 points, and best of 5 outside pickleball. */
export function assertStageFormatsForSport(tournament, stageFormats) {
  if (!stageFormats) return;
  const pickleballTournament = sportOf(tournament) === 'pickleball';
  for (const format of Object.values(stageFormats)) {
    if (format.gamesPerMatch === 5 && !pickleballTournament) {
      fail(422, 'VALIDATION_ERROR', 'Best of 5 is available for pickleball tournaments');
    }
    if (pickleballTournament && !pickleball.PICKLEBALL_POINTS_OPTIONS.includes(format.pointsPerGame)) {
      fail(422, 'VALIDATION_ERROR', 'Pickleball games are played to 11, 15 or 21 points');
    }
  }
}

/** Category checks by sport: pickleball point targets, and double elimination for pickleball only. */
export function assertCategoryForSport(tournament, input) {
  if (input.format === 'double_elimination' && sportOf(tournament) !== 'pickleball') {
    fail(422, 'VALIDATION_ERROR', 'Double elimination is available for pickleball tournaments');
  }
  assertStageFormatsForSport(tournament, input.stageFormats);
}

// The pure engine throws plain Errors for broken rules; surface them as 422s instead of 500s.
const asRuleErrors = engine => Object.freeze(Object.fromEntries(Object.entries(engine).map(([name, value]) => [
  name,
  typeof value !== 'function' ? value : (...args) => {
    try {
      return value(...args);
    } catch (error) {
      if (error?.status) throw error;
      fail(422, 'VALIDATION_ERROR', error.message);
    }
  },
])));

const pickleballResultEngine = asRuleErrors({
  sport: 'pickleball',
  validateNormalResult: pickleball.validateNormalResult,
  // Walkovers credit a full pickleball game (e.g. 11-0) instead of badminton's 21-0.
  buildMatchResult: ({ settings, round, ...input }) => badminton.buildMatchResult({
    ...input, round,
    settings: {
      ...settings,
      walkoverPointCredit: settings.walkoverPointCredit
        ?? { winnerPoints: pickleball.pickleballRulesFor(settings, round).pointsPerGame, loserPoints: 0 },
    },
  }),
});

/** Pickleball result rules with the badminton engine's call shape, or null for badminton tournaments. */
export const pickleballEngine = tournament => sportOf(tournament) === 'pickleball' ? pickleballResultEngine : null;
