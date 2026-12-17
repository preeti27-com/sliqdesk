import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import swaggerUi from 'swagger-ui-express';
import { env } from './config/env';
import { openApiDocument } from './docs/openapi';
import { logger } from './lib/logger';
import { prisma } from './lib/prisma';
import { redis, withTimeout } from './lib/redis';
import { authenticate } from './middleware/authenticate';
import { errorHandler, routeNotFound } from './middleware/error';
import { authRoutes } from './modules/auth/auth.routes';
import { dashboardRoutes } from './modules/dashboard/dashboard.routes';
import { memberRoutes } from './modules/members/member.routes';
import { notificationRoutes } from './modules/notifications/notification.routes';
import { organizationRoutes } from './modules/organization/organization.routes';
import { ticketRoutes } from './modules/tickets/ticket.routes';

const probe = (check: Promise<unknown>) =>
  withTimeout(check, 1_500, 'Health check').then(
    () => 'up',
    () => 'down',
  );

export function createApp() {
  const app = express();
  app.set('trust proxy', env.TRUST_PROXY_HOPS);

  app.use(
    helmet({
      // The stack is served over plain HTTP locally; TLS belongs to the proxy in front.
      contentSecurityPolicy: { directives: { upgradeInsecureRequests: null } },
    }),
  );
  app.use(cors({ origin: env.CORS_ORIGINS, credentials: true }));
  app.use(pinoHttp({ logger, autoLogging: { ignore: (req) => req.url === '/api/health' } }));
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

  app.get('/api/health', async (_req, res) => {
    const [database, cache] = await Promise.all([
      probe(prisma.$queryRaw`SELECT 1`),
      probe(redis().ping()),
    ]);
    const healthy = database === 'up' && cache === 'up';
    res.status(healthy ? 200 : 503).json({ success: healthy, data: { database, redis: cache } });
  });
  app.get('/api/docs.json', (_req, res) => {
    res.json(openApiDocument);
  });
  app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(openApiDocument));

  app.use('/api/auth', authRoutes);

  // Everything below requires a session. Mounted once here so that a new
  // router cannot be added without it.
  app.use('/api', authenticate);
  app.use('/api/tickets', ticketRoutes);
  app.use('/api/members', memberRoutes);
  app.use('/api/organization', organizationRoutes);
  app.use('/api/dashboard', dashboardRoutes);
  app.use('/api/notifications', notificationRoutes);

  app.use(routeNotFound);
  app.use(errorHandler);
  return app;
}
