import { id } from '../validators/common.js';
import { createUmpiresService } from '../services/umpires.js';

export function createUmpiresController(models, connection) {
  const service = createUmpiresService(models, connection);
  return {
    players: async (req, res) => {
      res.json(await service.listPlayers(req.user, id.parse(req.params.id), req.queryInput));
    },
    eligibility: async (req, res) => {
      const { playerId, courtId, day } = req.queryInput;
      res.json({ data: await service.eligible(req.user, id.parse(req.params.id), playerId, courtId, day) });
    },
    assignments: async (req, res) => {
      res.json(await service.listManager(req.user, id.parse(req.params.id), req.queryInput));
    },
    invite: async (req, res) => {
      res.status(201).json({ data: await service.invite(req.user, id.parse(req.params.id), req.input) });
    },
    regenerate: async (req, res) => {
      res.json({ data: await service.regenerate(req.user, id.parse(req.params.id), id.parse(req.params.assignmentId), req.input) });
    },
    revoke: async (req, res) => {
      res.json({ data: await service.revoke(req.user, id.parse(req.params.id), id.parse(req.params.assignmentId)) });
    },
    codeSent: async (req, res) => {
      res.json({ data: await service.markCodeSent(req.user, id.parse(req.params.id), id.parse(req.params.assignmentId)) });
    },
    myAssignments: async (req, res) => {
      res.json({ data: await service.listMine(req.user) });
    },
    accept: async (req, res) => {
      res.json({ data: await service.accept(req.user, id.parse(req.params.assignmentId)) });
    },
    decline: async (req, res) => {
      res.json({ data: await service.decline(req.user, id.parse(req.params.assignmentId)) });
    },
    unlock: async (req, res) => {
      res.json({ data: await service.unlock(req.user, req.input) });
    },
    dashboard: async (req, res) => {
      res.json({ data: await service.dashboard(req.user, req.queryInput.assignmentId) });
    },
    start: async (req, res) => {
      res.json({ data: await service.startMatch(req.user, req.input.assignmentId, id.parse(req.params.matchId), req.input.expectedSequence) });
    },
    coinToss: async (req, res) => {
      const { assignmentId, expectedSequence, ...input } = req.input;
      res.json({ data: await service.coinToss(req.user, id.parse(req.params.matchId), assignmentId, expectedSequence, input) });
    },
    point: async (req, res) => {
      res.json({ data: await service.point(req.user, id.parse(req.params.matchId), req.input.assignmentId, req.input.expectedSequence, req.input.side) });
    },
    timeout: async (req, res) => {
      res.json({ data: await service.timeout(req.user, id.parse(req.params.matchId), req.input.assignmentId, req.input.expectedSequence, req.input.side) });
    },
    undo: async (req, res) => {
      res.json({ data: await service.undo(req.user, id.parse(req.params.matchId), req.input.assignmentId, req.input.expectedSequence) });
    },
    resolvePrompt: async (req, res) => {
      res.json({ data: await service.resolvePrompt(req.user, id.parse(req.params.matchId), req.input.assignmentId, req.input.expectedSequence) });
    },
    withdraw: async (req,res) => {
      const {assignmentId,expectedSequence,losingSide,reason} = req.input;
      res.json({data:await service.withdraw(req.user,id.parse(req.params.matchId),assignmentId,expectedSequence,losingSide,reason)});
    },
    retirement: async (req, res) => {
      res.json({ data: await service.retire(req.user, id.parse(req.params.matchId), req.input.assignmentId, req.input.expectedSequence, req.input.losingSide, req.input.reason) });
    },
    defaultTimer: async (req, res) => {
      res.json({ data: await service.startDefaultTimer(req.user, id.parse(req.params.matchId), req.input.assignmentId, req.input.expectedSequence, req.input.absentSide) });
    },
    defaultFinalize: async (req, res) => {
      res.json({ data: await service.finalizeDefault(req.user, id.parse(req.params.matchId), req.input.assignmentId, req.input.expectedSequence) });
    },
    complete: async (req, res) => {
      res.json({ data: await service.complete(req.user, id.parse(req.params.matchId), req.input.assignmentId, req.input.expectedSequence) });
    },
    liveMatches: async (req, res) => {
      res.json(await service.liveMatches(req.user, id.parse(req.params.id), req.queryInput));
    },
    liveMatch: async (req, res) => {
      res.json({ data: await service.liveMatch(req.user, id.parse(req.params.matchId)) });
    },
    managerMatches: async (req, res) => {
      res.json(await service.managerMatches(req.user, req.queryInput.tournamentId, req.queryInput));
    },
    umpireResult: async (req, res) => {
      res.json({ data: await service.umpireResult(req.user, id.parse(req.params.matchId), req.input) });
    },
    umpireCorrect: async (req, res) => {
      res.json({ data: await service.umpireResult(req.user, id.parse(req.params.matchId), req.input, { correction: true }) });
    },
  };
}
