import { Router } from 'express';
import { z } from 'zod';
import { roles } from '../middleware/require-role.js';
import { validate } from '../middleware/validate.js';
import { id } from '../validators/common.js';
import { createHistoryService } from '../services/history.js';
import { createReportsService } from '../services/reports.js';
import { createEditionsService } from '../services/editions.js';

const page = {
  page: z.coerce.number().int().min(1).max(100000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10),
};
const historyQuery = z.object({ ...page, q: z.string().trim().max(100).optional(), year: z.coerce.number().int().min(2000).max(2100).optional() }).strict();
const pageQuery = z.object(page).strict();
const auditQuery = z.object({
  ...page, limit: z.coerce.number().int().min(1).max(100).default(20),
  targetType: z.enum(['tournament', 'tournament_category', 'registration', 'payment', 'refund', 'match', 'tournament_court', 'umpire_assignment']).optional(),
  action: z.string().trim().max(60).optional(),
}).strict();
const exportKind = z.enum(['masterlist', 'payments', 'results']);
const editionInput = z.object({ previousEditionId: id.nullable() }).strict();

const parse = (schema, value) => schema.parse(value ?? {});

/** History and player records (any signed-in user), organizer dashboard, reports, exports and audit. */
export function historyRouter(models, auth) {
  const router = Router();
  const history = createHistoryService(models);
  const reports = createReportsService(models);
  const editions = createEditionsService(models);
  const manager = [auth, roles('tournament_organizer')];
  const send = handler => async (req, res) => res.json(await handler(req));

  router.get('/history/tournaments', auth, send(req => history.list(req.user, parse(historyQuery, req.query))));
  router.get('/history/tournaments/:id', auth, send(async req => ({ data: await history.detail(req.user, id.parse(req.params.id)) })));
  router.get('/history/tournaments/:id/categories/:catId/matches', auth,
    send(req => history.matches(req.user, id.parse(req.params.id), id.parse(req.params.catId), parse(pageQuery, req.query))));
  router.get('/players/me/record', auth, roles('player'), send(req => history.record(req.user, req.user._id, parse(pageQuery, req.query))));
  router.get('/players/:id/record', auth, send(req => history.record(req.user, id.parse(req.params.id), parse(pageQuery, req.query))));

  router.get('/organizer/dashboard', ...manager, send(async req => ({ data: await reports.dashboard(req.user) })));
  router.get('/tournaments/:id/report', ...manager, send(async req => ({ data: await reports.report(req.user, id.parse(req.params.id)) })));
  router.get('/tournaments/:id/exports/:kind', ...manager, async (req, res) => {
    const file = await reports.exportCsv(req.user, id.parse(req.params.id), exportKind.parse(req.params.kind));
    res.set({
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${file.filename}"`,
      'Cache-Control': 'private, no-store',
    });
    res.send(file.csv);
  });
  router.get('/tournaments/:id/audit', ...manager, send(req => reports.audit(req.user, id.parse(req.params.id), parse(auditQuery, req.query))));
  router.patch('/tournaments/:id/edition', ...manager, validate(editionInput),
    send(async req => ({ data: await editions.link(req.user, id.parse(req.params.id), req.input) })));
  return router;
}
