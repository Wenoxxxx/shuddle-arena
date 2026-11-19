import * as badminton from './scoring.js';
import * as pickleball from './pickleball/scoring.js';
import { fail } from '../utils/http.js';

export const SPORTS = Object.freeze(['badminton', 'pickleball']);
export const PICKLEBALL_RULE_DEFAULTS = Object.freeze({ rallyScoring: false, timeoutsPerGame: 2 });
// shortcut: cap 99 stands in for "no cap" because stage formats require an int cap; upgrade if formats allow null caps.
export const pickleballOneGame = Object.freeze({ pointsPerGame: 11, winBy: 2, cap: 99, gamesPerMatch: 1, slotMinutes: 20 });

/** Tournament sport; documents created before the field existed are badminton. */
export const sportOf = tournament => tournament?.sport ?? 'badminton';

/** Sport an organizer creates tournaments for; organizers approved before the field existed are badminton. */
export const organizerSportOf = user => user?.organizerSport ?? 'badminton';

export const pickleballRules = tournament => ({ ...PICKLEBALL_RULE_DEFAULTS, ...tournament?.pickleballRules });

/** Default stage formats for a new category of this tournament's sport, or null to keep the badminton default. */
export const defaultStageFormats = tournament => sportOf(tournament) === 'pickleball'
  ? { bracket: pickleballOneGame, knockout: pickleballOneGame }
  : null;

/** Rejects pickleball stage formats that are not 11, 15 or 21 points. */
export function assertStageFormatsForSport(tournament, stageFormats) {
  if (sportOf(tournament) !== 'pickleball' || !stageFormats) return;
  for (const format of Object.values(stageFormats)) {
    if (!pickleball.PICKLEBALL_POINTS_OPTIONS.includes(format.pointsPerGame)) {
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

function createPickleballEngine(tournament) {
  const rules = pickleballRules(tournament);
  const withRules = settings => ({ ...settings, timeoutsPerGame: rules.timeoutsPerGame });
  return asRuleErrors({
    sport: 'pickleball',
    undoableActions: ['point', 'timeout'],
    createInitialScoreState: input => pickleball.createInitialScoreState({ ...input, rallyScoring: rules.rallyScoring }),
    // The umpire taps the side that won the rally; the engine decides point, server 2 or side-out.
    awardPoint: (state, side, settings, round) => pickleball.awardRally(state, side, withRules(settings), round),
    acknowledgePrompt: pickleball.acknowledgePrompt,
    undoPointState: (_state, event) => pickleball.undoState(event),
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
    callTimeout: (state, side, settings, round) => pickleball.callTimeout(state, side, withRules(settings), round),
  });
}

/** Pickleball scoring engine with the badminton engine's call shape, or null for badminton tournaments. */
export const pickleballEngine = tournament => sportOf(tournament) === 'pickleball'
  ? createPickleballEngine(tournament)
  : null;

/** Public serve details for live views: no player ids, only side, server number and the called score. */
export function liveServe(tournament, scoreState) {
  if (sportOf(tournament) !== 'pickleball' || !scoreState?.games?.length) return null;
  return {
    side: scoreState.serverSide ?? null,
    serverNumber: scoreState.serverNumber ?? null,
    call: pickleball.scoreCall(scoreState),
    timeoutsUsed: scoreState.timeoutsUsed ?? { A: 0, B: 0 },
  };
}
