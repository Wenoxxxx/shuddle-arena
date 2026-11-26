import { z } from 'zod';
import { createProblemsService } from '../services/problems.js';

const kind = z.enum(['refund', 'issue']);
const statuses = { refund: z.enum(['approved', 'rejected']), issue: z.enum(['in_progress', 'resolved', 'closed']) };

/** HTTP handlers for the Problems queue; scoping lives in the problems service. */
export function createProblemsController(models, connection) {
  const problems = createProblemsService(models, connection);
  return {
    list: async (req, res) => res.json({ data: await problems.list(req.user) }),
    decide: async (req, res) => {
      const type = kind.parse(req.params.kind);
      const status = statuses[type].parse(req.input.status);
      res.json({ data: await problems.decide(req.user, type, req.params.id, status, req.input.reason) });
    },
  };
}
