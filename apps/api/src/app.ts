import express, { Router, type Express } from 'express';
import type { Logger } from 'pino';
import type { ApiEnvelope, Health } from '@afaq/shared';
import { createErrorHandler, notFoundHandler } from './shared/errors.js';
import { requestIdMiddleware } from './shared/logging.js';

export type AppDeps = {
  logger: Logger;
  /** فحص جاهزية القاعدة؛ غيابه = تشغيل بلا قاعدة (skipped) */
  checkDb?: () => Promise<boolean>;
};

export const createApp = ({ logger, checkDb }: AppDeps): Express => {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 'loopback, linklocal, uniquelocal');
  app.use(requestIdMiddleware);
  app.use(express.json({ limit: '1mb' }));

  app.get('/health/live', (_req, res) => {
    res.json({ data: { status: 'ok' } });
  });

  app.get('/health/ready', async (_req, res) => {
    const db = checkDb ? ((await checkDb()) ? 'up' : 'down') : 'skipped';
    const health: Health = { status: db === 'down' ? 'degraded' : 'ok', checks: { db } };
    const body: ApiEnvelope<Health> = { data: health };
    res.status(db === 'down' ? 503 : 200).json(body);
  });

  // مسارات الـ API تحت /api/v1؛ تُضاف الوحدات هنا مع كل مرحلة
  const api = Router();
  app.use('/api/v1', api);

  app.use(notFoundHandler);
  app.use(createErrorHandler(logger));
  return app;
};
