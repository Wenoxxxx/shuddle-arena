import { createDrawsService } from '../services/draws.js';
import { id } from '../validators/common.js';

export function createDrawsController(models, connection) {
  const draws = createDrawsService(models, connection);
  return {
    getManager: async (req, res) => {
      const data = await draws.getManagerDraw(req.user, id.parse(req.params.id), id.parse(req.params.catId));
      res.json({ data });
    },
    generate: async (req, res) => {
      const data = await draws.generate(req.user, id.parse(req.params.id), id.parse(req.params.catId), req.input);
      res.json({ data });
    },
    regenerate: async (req, res) => {
      const data = await draws.generate(req.user, id.parse(req.params.id), id.parse(req.params.catId), {
        ...req.input, regenerate: true,
      });
      res.json({ data });
    },
    lock: async (req, res) => {
      const data = await draws.lock(req.user, id.parse(req.params.id), id.parse(req.params.catId), req.input);
      res.json({ data });
    },
    reset: async (req, res) => {
      const data = await draws.reset(req.user, id.parse(req.params.id), id.parse(req.params.catId), req.input);
      res.json({ data });
    },
    move: async (req, res) => {
      const data = await draws.move(req.user, id.parse(req.params.id), id.parse(req.params.catId), req.input);
      res.json({ data });
    },
    seed: async (req, res) => {
      const data = await draws.setSeed(req.user, id.parse(req.params.id), id.parse(req.params.catId), req.input);
      res.json({ data });
    },
    getPlayer: async (req, res) => {
      const data = await draws.getPlayerDraw(req.user, id.parse(req.params.id), id.parse(req.query.categoryId));
      res.json({ data: {
        tournamentName: data.tournamentName,
        category: {
          type: data.category.type, gender: data.category.gender, ageGroup: data.category.ageGroup ?? '',
          levelLabel: data.category.levelLabel ?? '', format: data.category.format,
        },
        matches: data.matches.map(({ stage, groupKey, roundNo, position, round, matchNumber, labelA, labelB, status }) => ({
          stage, groupKey: groupKey ?? null, roundNo, position, round, matchNumber, labelA, labelB, status,
        })),
      } });
    },
  };
}
