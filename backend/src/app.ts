import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { env } from './config/env.js';
import { isDatabaseReady } from './db/connection.js';
import { requestContextMiddleware } from './middleware/requestContext.js';
import { verifyOriginMiddleware } from './middleware/auth.js';
import { authRouter } from './routes/auth.js';
import { publicRouter } from './routes/public.js';
import { adminDashboardRouter } from './routes/admin/dashboard.js';
import { adminLicencesRouter } from './routes/admin/licences.js';
import { adminInventoryRouter } from './routes/admin/inventory.js';
import { adminImportsRouter } from './routes/admin/imports.js';
import { adminReportsRouter } from './routes/admin/reports.js';
import { adminFaqsRouter } from './routes/admin/faqs.js';
import { adminCategoriesRouter } from './routes/admin/categories.js';
import { sendError, sendSuccess } from './utils/response.js';

export function createApp() {
  const app = express();

  app.set('trust proxy', env.TRUST_PROXY ? 1 : false);
  app.disable('x-powered-by');

  app.use(requestContextMiddleware);
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'same-site' },
    })
  );
  app.use(
    cors({
      origin: env.ALLOWED_ORIGINS_LIST.length > 1 ? env.ALLOWED_ORIGINS_LIST : env.ALLOWED_ORIGIN,
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'X-CSRF-Token', 'X-Request-Id'],
    })
  );
  app.use(cookieParser());
  app.use(express.json({ limit: '2mb' }));
  app.use(verifyOriginMiddleware);

  // Health & Readiness endpoints
  app.get('/api/v1/health', (_req, res) => {
    return sendSuccess(res, { status: 'ok', service: 'single-pharmacy-backend' });
  });

  app.get('/api/v1/ready', (_req, res) => {
    if (!isDatabaseReady()) {
      return sendError(res, 503, 'DB_UNAVAILABLE', 'Database connection is not ready');
    }
    return sendSuccess(res, { status: 'ready', database: 'connected' });
  });

  // Require ready DB for all business routes
  app.use('/api/v1', (req, res, next) => {
    if (req.path === '/health' || req.path === '/ready') return next();
    if (!isDatabaseReady()) {
      return sendError(res, 503, 'DB_UNAVAILABLE', 'Database is unavailable. Please try again later.');
    }
    return next();
  });

  app.use('/api/v1/auth', authRouter);
  app.use('/api/v1/public', publicRouter);
  app.use('/api/v1/admin', adminDashboardRouter);
  app.use('/api/v1/admin', adminLicencesRouter);
  app.use('/api/v1/admin', adminInventoryRouter);
  app.use('/api/v1/admin', adminImportsRouter);
  app.use('/api/v1/admin', adminReportsRouter);
  app.use('/api/v1/admin', adminFaqsRouter);
  app.use('/api/v1/admin', adminCategoriesRouter);

  app.use((_req, res) => {
    return sendError(res, 404, 'NOT_FOUND', 'Endpoint not found');
  });

  // Global error handler — never leak stack traces or secrets
  app.use(
    (
      err: Error & { statusCode?: number; code?: string },
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction
    ) => {
      const status = err.statusCode && err.statusCode >= 400 ? err.statusCode : 500;
      const code = err.code || (status === 413 ? 'PAYLOAD_TOO_LARGE' : 'INTERNAL_ERROR');
      const message =
        status >= 500 ? 'An unexpected server error occurred' : err.message || 'Request error';
      return sendError(res, status, code, message);
    }
  );

  return app;
}
