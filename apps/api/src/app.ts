import express, { Router, type Express } from 'express';
import type { Logger } from 'pino';
import type { ApiEnvelope, Health } from '@afaq/shared';
import type { Db } from './db/index.js';
import {
  createAccountRouter,
  createAdminRouter,
  createAuthRouter,
  setAuthPolicy,
  type AuthSettings,
} from './modules/identity/index.js';
import { createCatalogAdminRouter, createCatalogPublicRouter } from './modules/catalog/index.js';
import { createFollowUpsPublicRouter } from './modules/conversion/index.js';
import { createApplicationsAdminRouter, createPortalRouter } from './modules/applications/index.js';
import {
  createConsultationsAdminRouter,
  createPortalMeetingsRouter,
  createPublicConsultationsRouter,
} from './modules/consultations/index.js';
import {
  createContentAdminRouter,
  createContentPublicRouter,
  createMediaPublicRouter,
} from './modules/content/index.js';
import { createSeoApiRouter, createSeoRootRouter } from './modules/seo/index.js';
import { createReportsAdminRouter } from './modules/reports/index.js';
import { createPortalPrivacyRouter, createPrivacyAdminRouter } from './modules/privacy/index.js';
import type { HealthReport } from './modules/ops/index.js';
import type { FileStore } from './shared/files.js';
import { createErrorHandler, notFoundHandler } from './shared/errors.js';
import { requestIdMiddleware } from './shared/logging.js';

export type AppDeps = {
  logger: Logger;
  /** فحص جاهزية القاعدة؛ غيابه = تشغيل بلا قاعدة (skipped) */
  checkDb?: () => Promise<boolean>;
  /** فحوص الجاهزية الكاملة (المرحلة 9)؛ إن وُجدت تحل محل checkDb */
  health?: () => Promise<HealthReport>;
  /** المصادقة والإدارة؛ غيابها = تشغيل بلا قاعدة (الهيكل فقط) */
  identity?: {
    db: Db;
    settings: AuthSettings;
    cookieSecure: boolean;
    loginRateLimit?: { windowMs: number; max: number };
    /** اسم بوت تيليجرام (بلا @)؛ غيابه = الربط غير متاح */
    telegramBotUsername?: string;
    /** أصل الموقع العام (PUBLIC_URL) للروابط المطلقة في وسوم الصفحات وsitemap */
    publicUrl?: string;
    /** حد معدّل النموذج العام للاستفسارات */
    publicRateLimit?: { windowMs: number; max: number };
    /** واجهة Umami لقسم الزيارات في التقارير؛ غيابها = القسم يطلب ضبط المفتاح */
    umami?: { url: string; apiKey: string } | null;
    umamiFetch?: typeof fetch;
  };
  /** تخزين المستندات المشفّر؛ غيابه = الرفع والتنزيل يردّان 503 */
  files?: FileStore;
};

export const createApp = ({
  logger,
  checkDb,
  health: readiness,
  identity,
  files,
}: AppDeps): Express => {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 'loopback, linklocal, uniquelocal');
  app.use(requestIdMiddleware);
  app.use(express.json({ limit: '1mb' }));

  app.get('/health/live', (_req, res) => {
    res.json({ data: { status: 'ok' } });
  });

  app.get('/health/ready', async (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (readiness) {
      const report = await readiness();
      const body: ApiEnvelope<Health> = { data: { status: report.status, checks: report.checks } };
      res.status(report.critical ? 503 : 200).json(body);
      return;
    }
    const db = checkDb ? ((await checkDb()) ? 'up' : 'down') : 'skipped';
    const health: Health = { status: db === 'down' ? 'degraded' : 'ok', checks: { db } };
    const body: ApiEnvelope<Health> = { data: health };
    res.status(db === 'down' ? 503 : 200).json(body);
  });

  // مسارات الـ API تحت /api/v1؛ تُضاف الوحدات هنا مع كل مرحلة
  const api = Router();
  app.use('/api/v1', api);
  if (identity) {
    setAuthPolicy({ requireAdminTotp: !!identity.settings.requireAdminTotp });
    api.use('/auth', createAuthRouter(identity));
    api.use('/account', createAccountRouter(identity));
    api.use('/admin', createAdminRouter(identity.db, identity.settings.jwtSecret));
    api.use('/admin', createCatalogAdminRouter(identity.db, identity.settings.jwtSecret));
    api.use('/catalog', createCatalogPublicRouter(identity.db));
    // إيقاف رسائل المتابعة من رابط البريد (بلا دخول)
    api.use(
      '/follow-ups',
      express.urlencoded({ extended: false, limit: '2kb' }),
      createFollowUpsPublicRouter(identity.db, identity.settings.jwtSecret),
    );
    api.use('/admin', createContentAdminRouter(identity.db, identity.settings.jwtSecret));
    api.use('/content', createContentPublicRouter(identity.db));
    api.use('/media', createMediaPublicRouter(identity.db));
    // وسوم الصفحات العامة (تُحقن في index.html عبر SSI في nginx) وsitemap وrobots
    const publicUrl = identity.publicUrl ?? 'http://localhost:5173';
    api.use('/seo', createSeoApiRouter(identity.db, publicUrl));
    app.use(createSeoRootRouter(identity.db, publicUrl));
    api.use(
      '/admin',
      createApplicationsAdminRouter(identity.db, identity.settings.jwtSecret, files),
    );
    // الخصوصية قبل البوابة: حارسها مقصور على /portal/privacy
    api.use('/portal', createPortalPrivacyRouter(identity.db, identity.settings.jwtSecret));
    api.use('/admin', createPrivacyAdminRouter(identity.db, identity.settings.jwtSecret, files));
    // الاستشارات قبل البوابة: حارسها مقصور على /portal/meetings
    api.use('/portal', createPortalMeetingsRouter(identity.db, identity.settings.jwtSecret));
    api.use('/portal', createPortalRouter(identity.db, identity.settings.jwtSecret, files, logger));
    api.use('/admin', createConsultationsAdminRouter(identity.db, identity.settings.jwtSecret));
    api.use(
      '/admin',
      createReportsAdminRouter(
        identity.db,
        identity.settings.jwtSecret,
        identity.umami,
        identity.umamiFetch,
      ),
    );
    api.use(
      '/public',
      createPublicConsultationsRouter(identity.db, identity.settings.jwtSecret, {
        publicRateLimit: identity.publicRateLimit,
      }),
    );
  }

  app.use(notFoundHandler);
  app.use(createErrorHandler(logger));
  return app;
};
