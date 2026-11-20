import { createResultsService } from '../services/results.js';
import { id } from '../validators/common.js';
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
    disqualify: async (_req, _res) => {
      fail(403, 'FORBIDDEN', 'Only the assigned umpire records a disqualification at the court.');
    },
  };
}
