import { Router } from 'express';
import { roles } from '../middleware/require-role.js';
import { validate } from '../middleware/validate.js';
import { limit } from '../middleware/security.js';
import {
  assignmentActionInput, assignmentIdQuery, coinTossInput, defaultArrivedInput, defaultOverrideInput, defaultTimerInput,
  liveMatchesQuery, managerMatchesQuery, matchStartInput, matchUmpireInput, organizerCorrectionInput,
  retirementInput, scoreActionInput, scoreInput, umpireAssignmentQuery,
  umpireEligibilityQuery, umpireInviteInput, umpirePlayerQuery, umpireRegenerateInput, umpireAssignInput,
  umpireUnlockInput,
} from '../validators/umpires.js';
import { createUmpiresController } from '../controllers/umpires.js';

const query = schema => (req, _res, next) => { req.queryInput = schema.parse(req.query); next(); };

export function umpireRouter(models, connection, auth, config) {
  const router = Router();
  const controller = createUmpiresController(models, connection, config);
  const manager = [auth, roles('tournament_organizer')];
  const player = [auth, roles('player')];
  // Per-IP cap on court-code attempts, on top of the per-assignment lockout after wrong codes.
  const codeAttempts = limit(15 * 60000, 20);

  router.get('/tournaments/:id/umpire-players', ...manager, query(umpirePlayerQuery), controller.players);
  router.get('/tournaments/:id/umpire-eligibility', ...manager, query(umpireEligibilityQuery), controller.eligibility);
  router.get('/tournaments/:id/umpire-assignments', ...manager, query(umpireAssignmentQuery), controller.assignments);
  router.post('/tournaments/:id/umpire-assignments', ...manager, validate(umpireInviteInput), controller.invite);
  router.post('/tournaments/:id/umpire-assignments/:assignmentId/regenerate',
    ...manager, validate(umpireRegenerateInput), controller.regenerate);
  router.post('/tournaments/:id/umpire-assignments/:assignmentId/revoke',
    ...manager, validate(assignmentActionInput), controller.revoke);
  router.post('/tournaments/:id/umpire-assignments/:assignmentId/assign',
    ...manager, validate(umpireAssignInput), controller.assignCourt);
  router.get('/organizer/matches', ...manager, query(managerMatchesQuery), controller.managerMatches);
  router.patch('/tournaments/:id/matches/:matchId/correction', ...manager, validate(organizerCorrectionInput), controller.organizerCorrect);
  router.post('/tournaments/:id/matches/:matchId/umpire', ...manager, validate(matchUmpireInput), controller.assignMatchUmpire);
  router.delete('/tournaments/:id/umpire-assignments/:assignmentId', ...manager, controller.removeAssignment);
  router.post('/umpire/matches/:matchId/withdraw', ...player, validate(retirementInput), controller.withdraw);

  router.get('/umpire/assignments', ...player, controller.myAssignments);
  router.patch('/umpire/assignments/:assignmentId/accept',
    ...player, validate(assignmentActionInput), controller.accept);
  router.patch('/umpire/assignments/:assignmentId/decline',
    ...player, validate(assignmentActionInput), controller.decline);
  router.post('/umpire/unlock', codeAttempts, ...player, validate(umpireUnlockInput), controller.unlock);
  router.get('/umpire/dashboard', ...player, query(assignmentIdQuery), controller.dashboard);
  router.post('/umpire/matches/:matchId/start', ...player, validate(matchStartInput), controller.start);
  router.post('/umpire/matches/:matchId/coin-toss', ...player, validate(coinTossInput), controller.coinToss);
  router.post('/umpire/matches/:matchId/point', ...player, validate(scoreInput), controller.point);
  router.post('/umpire/matches/:matchId/timeout', ...player, validate(scoreInput), controller.timeout);
  router.post('/umpire/matches/:matchId/undo', ...player, validate(scoreActionInput), controller.undo);
  router.post('/umpire/matches/:matchId/prompt', ...player, validate(scoreActionInput), controller.resolvePrompt);
  router.post('/umpire/matches/:matchId/retire', ...player, validate(retirementInput), controller.retirement);
  router.post('/umpire/matches/:matchId/default-timer', ...player, validate(defaultTimerInput), controller.defaultTimer);
  router.post('/umpire/matches/:matchId/default-arrived', ...player, validate(defaultArrivedInput), controller.defaultArrived);
  router.post('/tournaments/:id/matches/:matchId/default-override', ...manager, validate(defaultOverrideInput), controller.defaultOverride);
  router.post('/umpire/matches/:matchId/default-finalize', ...player, validate(scoreActionInput), controller.defaultFinalize);
  router.post('/umpire/matches/:matchId/complete', ...player, validate(scoreActionInput), controller.complete);
  router.get('/tournaments/:id/live', ...player, query(liveMatchesQuery), controller.liveMatches);
  router.get('/matches/:matchId/live', ...player, controller.liveMatch);
  router.get('/matches/:matchId/point-log', ...player, controller.pointLog);
  router.get('/live/stream', ...player, controller.liveStream);
  return router;
}
