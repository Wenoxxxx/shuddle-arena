import { id } from '../validators/common.js';
import { fail } from '../utils/http.js';
import { createUmpiresService, runDefaultTimerExpiryJob } from '../services/umpires.js';
import { emitLiveScore, liveScoreBus } from '../services/live-scores.js';
import { liveStreamQuery } from '../validators/umpires.js';

export function createUmpiresController(models, connection, config) {
  const service = createUmpiresService(models, connection, { config });
  // Every score-changing action pushes the match id so live subscribers refresh without polling.
  const scored = handler => async (req, res) => {
    const data = await handler(req);
    emitLiveScore(req.params.matchId);
    res.json({ data });
  };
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
    removeAssignment: async (req, res) => {
      res.json({ data: await service.removeAssignment(req.user, id.parse(req.params.id), id.parse(req.params.assignmentId)) });
    },
    assignCourt: async (req, res) => {
      res.json({ data: await service.assignMatch(req.user, id.parse(req.params.id), id.parse(req.params.assignmentId), req.input) });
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
    start: scored(req => service.startMatch(req.user, req.input.assignmentId, id.parse(req.params.matchId), req.input.expectedSequence)),
    coinToss: scored(req => {
      const { assignmentId, expectedSequence, ...input } = req.input;
      return service.coinToss(req.user, id.parse(req.params.matchId), assignmentId, expectedSequence, input);
    }),
    point: scored(req => service.point(req.user, id.parse(req.params.matchId), req.input.assignmentId, req.input.expectedSequence, req.input.side)),
    timeout: scored(req => service.timeout(req.user, id.parse(req.params.matchId), req.input.assignmentId, req.input.expectedSequence, req.input.side)),
    undo: scored(req => service.undo(req.user, id.parse(req.params.matchId), req.input.assignmentId, req.input.expectedSequence)),
    resolvePrompt: scored(req => service.resolvePrompt(req.user, id.parse(req.params.matchId), req.input.assignmentId, req.input.expectedSequence)),
    withdraw: scored(req => {
      const {assignmentId,expectedSequence,losingSide,reason} = req.input;
      return service.withdraw(req.user,id.parse(req.params.matchId),assignmentId,expectedSequence,losingSide,reason);
    }),
    retirement: scored(req => service.retire(req.user, id.parse(req.params.matchId), req.input.assignmentId, req.input.expectedSequence, req.input.losingSide, req.input.reason)),
    defaultTimer: scored(req => service.startDefaultTimer(req.user, id.parse(req.params.matchId), req.input.assignmentId, req.input.expectedSequence, req.input.absentSide, req.input.absentPlayerId, req.input.absentPlayerIds)),
    defaultArrived: scored(req => service.arriveDefault(req.user, id.parse(req.params.matchId), req.input.assignmentId, req.input.expectedSequence, req.input.absentPlayerIds)),
    defaultFinalize: scored(req => service.finalizeDefault(req.user, id.parse(req.params.matchId), req.input.assignmentId, req.input.expectedSequence)),
    defaultOverride: async (req, res) => {
      const data = await service.overrideDefault(req.user, id.parse(req.params.id), id.parse(req.params.matchId), req.input);
      res.json({ data });
    },
    complete: scored(req => service.complete(req.user, id.parse(req.params.matchId), req.input.assignmentId, req.input.expectedSequence)),
    liveMatches: async (req, res) => {
      await runDefaultTimerExpiryJob({ models, connection });
      res.json(await service.liveMatches(req.user, id.parse(req.params.id), req.queryInput));
    },
    liveMatch: async (req, res) => {
      await runDefaultTimerExpiryJob({ models, connection });
      res.json({ data: await service.liveMatch(req.user, id.parse(req.params.matchId)) });
    },
    pointLog: async (req, res) => {
      res.json({ data: await service.pointLog(req.user, id.parse(req.params.matchId)) });
    },
    /** Server-sent events: pushes the fresh snapshot whenever a subscribed match scores. */
    liveStream: async (req, res) => {
      const { match, tournament } = liveStreamQuery.parse(req.query);
      const matchId = match ?? null;
      const tournamentIds = tournament ? (Array.isArray(tournament) ? tournament.map(String) : [String(tournament)]) : null;
      let hello;
      if (matchId) {
        // Throws 404 unless the match belongs to a published tournament.
        hello = await service.liveMatch(req.user, matchId);
      } else {
        const published = await models.tournaments.findOne({
          _id: { $in: tournamentIds }, schedulePublishedAt: { $type: 'date' },
          status: { $in: ['open', 'closed', 'ongoing', 'completed'] },
        }).select('_id').lean();
        if (!published) fail(404, 'NOT_FOUND', 'Published tournament live scores not found');
      }
      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      });
      res.write(': connected\n\n');
      if (hello) res.write(`event: score\ndata: ${JSON.stringify({ id: matchId, ...hello })}\n\n`);
      const heartbeat = setInterval(() => {
        if (!res.writableEnded) res.write(': ping\n\n');
      }, 25000);
      const onScore = async changedId => {
        try {
          if (matchId && String(changedId) !== String(matchId)) return;
          if (tournamentIds) {
            const changed = await models.matches.findById(changedId).select('tournamentId').lean();
            if (!changed || !tournamentIds.includes(String(changed.tournamentId))) return;
          }
          const snapshot = await service.liveMatch(req.user, changedId).catch(() => null);
          if (!snapshot || res.writableEnded) return;
          res.write(`event: score\ndata: ${JSON.stringify({ id: String(changedId), ...snapshot })}\n\n`);
        } catch {
          // A slow subscriber never breaks the stream; the next event retries.
        }
      };
      liveScoreBus.on('score', onScore);
      req.on('close', () => {
        clearInterval(heartbeat);
        liveScoreBus.off('score', onScore);
      });
    },
    managerMatches: async (req, res) => {
      res.json(await service.managerMatches(req.user, req.queryInput.tournamentId, req.queryInput));
    },
    organizerCorrect: async (req, res) => {
      const data = await service.organizerCorrect(req.user, id.parse(req.params.id), id.parse(req.params.matchId), req.input);
      emitLiveScore(req.params.matchId);
      res.json({ data });
    },
    assignMatchUmpire: async (req, res) => {
      const data = await service.assignMatchUmpire(req.user, id.parse(req.params.id), id.parse(req.params.matchId), req.input);
      res.json({ data });
    },
  };
}
