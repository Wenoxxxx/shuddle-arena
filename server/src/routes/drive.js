import express, { Router } from 'express';
import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { fail } from '../utils/http.js';
import { googleConfigured, googleSettings, integrationEnabled } from '../services/integrations.js';
import { authorizationUrl, connectDrive, disconnectDrive, driveCredentials, reportFilename, saveReportPdf } from '../services/drive.js';

const workspaces = [['superadmin', 'superadmin'], ['court_owner', 'court-owner'], ['staff', 'staff'], ['tournament_organizer', 'organizer'], ['player', 'player']];
const workspaceFor = user => workspaces.find(([role]) => user.roles.includes(role))?.[1];

const reportQuery = z.object({
  filename: z.string().trim().min(1).max(120),
  type: z.enum(['platform', 'facility', 'booking', 'revenue', 'tournament', 'user_activity']),
});

export function driveRouter(models, config, auth) {
  const router = Router();
  const redirectUri = config.GOOGLE_DRIVE_REDIRECT_URI;

  router.get('/drive/status', auth, async (req, res) => {
    const { credentials } = await googleSettings(models, config);
    const connection = await models.drive_connections.findOne({ userId: req.user._id }).select('folderUrl').lean();
    res.json({ data: { configured: googleConfigured(credentials), connected: Boolean(connection), folderUrl: connection?.folderUrl ?? null } });
  });

  router.get('/drive/connect', auth, async (req, res) => {
    const credentials = await driveCredentials(models, config);
    req.session.driveOAuthState = randomBytes(32).toString('hex');
    res.redirect(authorizationUrl(credentials, redirectUri, req.session.driveOAuthState));
  });

  router.get('/drive/callback', async (req, res) => {
    const expected = req.session.driveOAuthState;
    delete req.session.driveOAuthState;
    const user = req.session.userId ? await models.users.findOne({ _id: req.session.userId, status: 'active' }).lean() : null;
    const workspace = user && workspaceFor(user);
    if (!workspace) return res.redirect(`${config.CORS_ORIGIN}/auth/login`);
    const back = status => res.redirect(`${config.CORS_ORIGIN}/${workspace}/profile?drive=${status}`);
    const { code, state } = req.query;
    if (!expected || state !== expected || typeof code !== 'string') return back('failed');
    try {
      await connectDrive(models, config, user._id, code, redirectUri);
      return back('connected');
    } catch (error) {
      console.error('Drive connect failed:', error.name, error.code ?? error.status ?? '', error.message);
      return back('failed');
    }
  });

  router.delete('/drive', auth, async (req, res) => {
    await disconnectDrive(models, req.user._id);
    res.status(204).end();
  });

  router.post('/drive/reports', auth, express.raw({ type: 'application/pdf', limit: '10mb' }), async (req, res) => {
    if (!await integrationEnabled(models, 'drive')) fail(503, 'DRIVE_DISABLED', 'Google Drive saving is disabled.');
    if (!await integrationEnabled(models, 'pdf_reports')) fail(503, 'PDF_REPORTS_DISABLED', 'PDF reports are disabled.');
    const { filename, type } = reportQuery.parse(req.query);
    if (!Buffer.isBuffer(req.body) || !req.body.subarray(0, 5).equals(Buffer.from('%PDF-'))) {
      fail(422, 'VALIDATION_ERROR', 'Upload a PDF file');
    }
    const { folderUrl, fileUrl } = await saveReportPdf(models, config, req.user._id, reportFilename(filename), req.body);
    await models.reports.create({ requestedBy: req.user._id, type, status: 'ready', format: 'pdf', fileUrl });
    res.status(201).json({ data: { folderUrl, fileUrl } });
  });

  return router;
}
