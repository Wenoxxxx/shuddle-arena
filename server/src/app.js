import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { createSessionMiddleware } from './config/session.js';
import { limit, requestSecurity } from './middleware/security.js';
import { authRouter } from './routes/auth.js';
import { authentication } from './middleware/auth.js';
import { ApiError } from './utils/http.js';
import { errorHandler } from './middleware/error-handler.js';
import { courtRouter } from './routes/courts.js';
import { bookingRouter } from './routes/bookings.js';
import { tournamentRouter } from './routes/tournaments.js';
import { profileRouter } from './routes/profile.js';
import { entryRouter } from './routes/entries.js';
import { tournamentPaymentRouter } from './routes/tournament-payments.js';
import { resourceRouter } from './routes/resources.js';
import { staffInvitationRouter } from './routes/staff-invitations.js';
import { adminRouter } from './routes/admin.js';
import { driveRouter } from './routes/drive.js';

/** Assemble an injectable Express app using an already-connected database. */
export async function createApp({ connection, models, config }) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', config.TRUST_PROXY);
  app.use(helmet());
  app.use(cors({ origin: config.CORS_ORIGIN, credentials: true }));
  app.use('/api', limit(15 * 60000, 300));
  app.use(requestSecurity(config));
  app.use(express.json({ limit: '100kb' }));
  app.use(createSessionMiddleware(connection, config));
  app.use('/api', (_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  const auth = authentication(models, config.SESSION_MAX_AGE_MS);
  app.get('/api/health', (_req, res) => res.status(connection.readyState === 1 ? 200 : 503).json({ data: { status: connection.readyState === 1 ? 'ok' : 'unavailable' } }));
  app.use('/api/auth', await authRouter(models, config, auth, limit(15 * 60000, 5)));
  app.use('/api', courtRouter(models, auth));
  app.use('/api', bookingRouter(models, connection, config, auth));
  app.use('/api', profileRouter(models, connection, config, auth));
  app.use('/api', entryRouter(models, connection, config, auth));
  app.use('/api', tournamentRouter(models, connection, config, auth, limit(60 * 60000, 10)));
  app.use('/api', tournamentPaymentRouter(models, connection, config, auth));
  app.use('/api', resourceRouter(models, connection, auth));
  app.use('/api', staffInvitationRouter(models, connection, auth));
  app.use('/api', driveRouter(models, config, auth));
  app.use('/api/admin', adminRouter(models, connection, auth, config));
  app.use((_req, _res, next) => next(new ApiError(404, 'NOT_FOUND', 'Endpoint not found')));
  app.use(errorHandler);
  return app;
}
