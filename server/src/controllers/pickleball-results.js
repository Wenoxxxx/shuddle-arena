import { id } from '../validators/common.js';
import { createPickleballResultsService } from '../services/pickleball/results.js';

export function createPickleballResultsController(models, connection) {
  const service = createPickleballResultsService(models, connection);
  return {
    record: async (req, res) => {
      res.status(201).json({ data: await service.record(req.user, id.parse(req.params.id), id.parse(req.params.matchId), req.input) });
    },
    edit: async (req, res) => {
      res.json({ data: await service.edit(req.user, id.parse(req.params.id), id.parse(req.params.matchId), req.input) });
    },
  };
}
