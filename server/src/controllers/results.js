import { createResultsService } from '../services/results.js';
import { z } from 'zod';
import { id } from '../validators/common.js';
import { sports } from '../validators/tournaments.js';
import { fail } from '../utils/http.js';

export function createResultsController(models, connection) {
  const service = createResultsService(models, connection);
  return {
    category: async (req, res) => {
      res.json({ data: await service.categoryView(req.user, id.parse(req.params.id), id.parse(req.params.catId)) });
    },
    results: async (req, res) => {
      res.json({ data: await service.tournamentResults(req.user, id.parse(req.params.id)) });
    },
    champions: async (req, res) => {
      res.json({ data: await service.champions(req.user, id.parse(req.params.id)) });
    },
    complete: async (req, res) => {
      res.json({ data: await service.complete(req.user, id.parse(req.params.id), req.input) });
    },
    // Guest handlers pass no user, so the service applies the same rules as for a signed-in non-manager.
    guestTournaments: async (req, res) => {
      const { sport } = z.object({ sport: z.enum(sports) }).parse(req.query);
      res.json({ data: await service.guestTournaments(sport) });
    },
    guestResults: async (req, res) => {
      res.json({ data: await service.tournamentResults(null, id.parse(req.params.id)) });
    },
    guestCategory: async (req, res) => {
      res.json({ data: await service.categoryView(null, id.parse(req.params.id), id.parse(req.params.catId)) });
    },
    disqualify: async (_req, _res) => {
      fail(403, 'FORBIDDEN', 'Only the assigned umpire records a disqualification at the court.');
    },
  };
}
