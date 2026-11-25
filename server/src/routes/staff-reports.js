import { Router } from 'express';
import { roles } from '../middleware/require-role.js';
import { integrationEnabled } from '../services/integrations.js';
import { createStaffReportsService } from '../services/staff-reports.js';
import { fail } from '../utils/http.js';
import { staffReportQuery, staffReportType } from '../validators/staff-reports.js';

/** Front-desk reports: tournaments, organizers, players and recent court collections only. */
export function staffReportRouter(models, auth) {
  const router = Router();
  const reports = createStaffReportsService(models);
  router.get('/staff/reports/:type', auth, roles('staff'), async (req, res) => {
    const type = staffReportType.parse(req.params.type);
    const query = staffReportQuery[type].parse(req.query);
    if (query.format !== 'csv') return res.json({ data: await reports.build(type, query) });
    if (!await integrationEnabled(models, 'pdf_reports')) fail(503, 'PDF_REPORTS_DISABLED', 'Report exports are disabled.');
    const csv = await reports.exportCsv(req.user, type, query);
    res.set({
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="staff-${type}-report.csv"`,
      'Cache-Control': 'private, no-store',
    });
    res.send(csv);
  });
  return router;
}
