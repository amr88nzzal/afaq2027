import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import {
  MAX_EXPORT_ROWS,
  REPORT_EXPORTS,
  reportLangSchema,
  reportQuerySchema,
  type Permission,
  type ReportExport,
} from '@afaq/shared';
import type { Db } from '../../db/index.js';
import { audit, withActor } from '../../db/context.js';
import { AppError } from '../../shared/errors.js';
import { actorOf, createAuthenticate, requireKind, requirePermission } from '../identity/index.js';
import { applicationsCsv, inquiriesCsv, summaryCsv } from './csv.js';
import {
  applicationRows,
  buildDashboard,
  countApplicationRows,
  countInquiryRows,
  inquiryRows,
} from './service.js';
import { createUmamiClient, type UmamiConfig } from './umami.js';
import { buildVisitsReport } from './visits.js';

const exportParam = z.object({ report: z.enum(REPORT_EXPORTS) });

/** صلاحية البيانات الأصلية فوق reports.read: تصدير صفوف الطلاب أو الاستفسارات يكشف بياناتهم */
const EXPORT_PERMISSION: Record<ReportExport, Permission | null> = {
  summary: null,
  applications: 'applications.read',
  inquiries: 'inquiries.read',
};

const requireExportPermission: RequestHandler = (req, _res, next) => {
  const parsed = exportParam.safeParse(req.params);
  if (!parsed.success) return next(new AppError('NOT_FOUND', 404, 'التقرير غير موجود'));
  const needed = EXPORT_PERMISSION[parsed.data.report];
  if (needed && !req.auth?.permissions.includes(needed)) {
    return next(new AppError('FORBIDDEN', 403, 'لا تملك الصلاحية', { required: needed }));
  }
  next();
};

/**
 * المؤشرات والتقارير: /api/v1/admin/reports
 * GET /dashboard?from&to&tz         لوحة الأرقام (reports.read)
 * GET /visits?from&to&tz           الزيارات من Umami (reports.read)
 * GET /export/:report?from&to&tz&lang  ملف CSV (reports.read + صلاحية البيانات)، ويُسجَّل في التدقيق
 */
export const createReportsAdminRouter = (
  db: Db,
  jwtSecret: string,
  umami?: UmamiConfig | null,
  fetchImpl?: typeof fetch,
): Router => {
  const router = Router();
  const umamiClient = umami ? createUmamiClient(umami, fetchImpl) : null;
  router.use(
    '/reports',
    createAuthenticate(db, jwtSecret),
    requireKind('staff'),
    requirePermission('reports.read'),
  );

  router.get('/reports/dashboard', async (req, res, next) => {
    try {
      const q = reportQuerySchema.parse(req.query);
      const data = await withActor(db, actorOf(req), (ctx) => buildDashboard(ctx, q));
      res.setHeader('Cache-Control', 'private, no-store');
      res.json({ data });
    } catch (err) {
      next(err);
    }
  });

  // الزيارات من Umami (قياس الموقع العام بلا كوكيز): الخادم يسأل Umami بمفتاحه السري
  router.get('/reports/visits', async (req, res, next) => {
    try {
      const q = reportQuerySchema.parse(req.query);
      const data = await withActor(db, actorOf(req), (ctx) =>
        buildVisitsReport(ctx, q, umamiClient),
      );
      res.setHeader('Cache-Control', 'private, no-store');
      res.json({ data });
    } catch (err) {
      next(err);
    }
  });

  router.get('/reports/export/:report', requireExportPermission, async (req, res, next) => {
    try {
      const { report } = exportParam.parse(req.params);
      const q = reportQuerySchema.parse(req.query);
      const { lang } = reportLangSchema.parse({ lang: req.query['lang'] });
      const { csv, count } = await withActor(db, actorOf(req), async (ctx) => {
        let csv: string;
        let count: number;
        if (report === 'summary') {
          csv = summaryCsv(await buildDashboard(ctx, q), lang);
          count = 1;
        } else {
          count =
            report === 'applications'
              ? await countApplicationRows(ctx, q)
              : await countInquiryRows(ctx, q);
          if (count > MAX_EXPORT_ROWS) {
            throw new AppError('EXPORT_TOO_LARGE', 422, 'الفترة كبيرة؛ اختر فترة أقصر', {
              rows: count,
              max: MAX_EXPORT_ROWS,
            });
          }
          csv =
            report === 'applications'
              ? applicationsCsv(await applicationRows(ctx, q, lang), lang)
              : inquiriesCsv(await inquiryRows(ctx, q), lang);
        }
        // كل تصدير يُسجَّل: من صدّر ماذا ولأي فترة وكم صفاً
        await audit(ctx, {
          action: 'export',
          entity: 'reports',
          after: { report, from: q.from, to: q.to, tz: q.tz, lang, rows: count },
        });
        return { csv, count };
      });
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="afaq-${report}-${q.from}_${q.to}.csv"`,
      );
      res.setHeader('Cache-Control', 'private, no-store');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('X-Row-Count', String(count));
      res.send(csv);
    } catch (err) {
      next(err);
    }
  });

  return router;
};
