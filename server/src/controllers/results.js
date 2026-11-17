import { createResultsService } from '../services/results.js';
import { id } from '../validators/common.js';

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
    disqualify: async (req, res) => {
      res.json({
        data: await service.disqualify(
          req.user, id.parse(req.params.id), id.parse(req.params.catId), id.parse(req.params.entryId), req.input,
        ),
      });
    },
    tieBreak: async (req, res) => {
      res.json({ data: await service.updateTieBreak(req.user, id.parse(req.params.id), req.input) });
    },
  };
}
