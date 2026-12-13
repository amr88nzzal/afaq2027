import { Router, type Response } from 'express';
import { z } from 'zod';
import { eraseStudentSchema, erasureRequestSchema, type StudentDataExport } from '@afaq/shared';
import type { Db } from '../../db/index.js';
import { withActor } from '../../db/context.js';
import type { FileStore } from '../../shared/files.js';
import { actorOf, createAuthenticate, requireKind, requirePermission } from '../identity/index.js';
import { invalidateAuthCache } from '../identity/auth-cache.js';
import { createRateLimit } from '../identity/rate-limit.js';
import {
  auditExport,
  cancelErasureRequest,
  eraseStudent,
  exportStudentData,
  getPrivacyStatus,
  loadStudentInquiries,
  notifyErasureRequest,
  requestErasure,
} from './service.js';

const idParam = z.object({ id: z.string().uuid() });

const sendExport = (res: Response, data: StudentDataExport) => {
  const day = data.generatedAt.slice(0, 10);
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Content-Disposition', `attachment; filename="afaq-my-data-${day}.json"`);
  res.type('application/json').send(JSON.stringify({ data }, null, 2));
};

/**
 * خصوصية الطالب: /api/v1/portal/privacy
 * GET    /privacy                 حالة طلب الحذف
 * GET    /privacy/export          نسخة بياناته (JSON)، مسجَّلة في التدقيق
 * POST   /privacy/erasure-request طلب حذف بكلمة المرور (ينبّه المسؤولين)
 * DELETE /privacy/erasure-request إلغاء الطلب قبل تنفيذه
 */
export const createPortalPrivacyRouter = (db: Db, jwtSecret: string): Router => {
  const router = Router();
  router.use('/privacy', createAuthenticate(db, jwtSecret), requireKind('student'));
  // التحقق من كلمة المرور مكلف ويمكن تخمينه: حدّ لكل عنوان
  const limit = createRateLimit({ windowMs: 15 * 60_000, max: 10 });

  router.get('/privacy', async (req, res, next) => {
    try {
      const data = await withActor(db, actorOf(req), (ctx) =>
        getPrivacyStatus(ctx, req.auth!.userId),
      );
      res.json({ data });
    } catch (err) {
      next(err);
    }
  });

  router.get('/privacy/export', async (req, res, next) => {
    try {
      const me = req.auth!.userId;
      const data = await withActor(db, actorOf(req), async (ctx) => {
        const out = await exportStudentData(ctx, me, (email) =>
          // الاستفسارات للموظفين والنظام فقط في RLS: تُقرأ هنا بالنظام مقيّدة بحساب الطالب وبريده
          withActor(db, { kind: 'system', requestId: req.requestId }, (sys) =>
            loadStudentInquiries(sys, me, email),
          ),
        );
        await auditExport(ctx, me);
        return out;
      });
      sendExport(res, data);
    } catch (err) {
      next(err);
    }
  });

  router.post('/privacy/erasure-request', limit, async (req, res, next) => {
    try {
      const me = req.auth!.userId;
      const { password } = erasureRequestSchema.parse(req.body);
      const created = await withActor(db, actorOf(req), (ctx) => requestErasure(ctx, me, password));
      if (created) {
        await withActor(db, { kind: 'system', requestId: req.requestId }, (sys) =>
          notifyErasureRequest(sys, me),
        );
      }
      const data = await withActor(db, actorOf(req), (ctx) => getPrivacyStatus(ctx, me));
      res.json({ data });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/privacy/erasure-request', async (req, res, next) => {
    try {
      await withActor(db, actorOf(req), (ctx) => cancelErasureRequest(ctx, req.auth!.userId));
      res.status(204).end();
    } catch (err) {
      next(err);
    }
  });

  return router;
};

/**
 * للموظفين: /api/v1/admin/students/:id/{export,erase}
 * GET  /export  نسخة بيانات الطالب (students.read)، مسجَّلة في التدقيق
 * POST /erase   مسح البيانات الشخصية نهائياً (students.erase) بتأكيد بريد الطالب
 */
export const createPrivacyAdminRouter = (db: Db, jwtSecret: string, files?: FileStore): Router => {
  const router = Router();
  const auth = [createAuthenticate(db, jwtSecret), requireKind('staff')];

  router.get(
    '/students/:id/export',
    ...auth,
    requirePermission('students.read'),
    async (req, res, next) => {
      try {
        const { id } = idParam.parse(req.params);
        const data = await withActor(db, actorOf(req), async (ctx) => {
          const out = await exportStudentData(ctx, id, (email) =>
            loadStudentInquiries(ctx, id, email),
          );
          await auditExport(ctx, id);
          return out;
        });
        sendExport(res, data);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/students/:id/erase',
    ...auth,
    requirePermission('students.erase'),
    async (req, res, next) => {
      try {
        const { id } = idParam.parse(req.params);
        const { confirmEmail } = eraseStudentSchema.parse(req.body);
        const keys = await withActor(db, actorOf(req), (ctx) =>
          eraseStudent(ctx, id, confirmEmail),
        );
        invalidateAuthCache(id);
        // بعد الالتزام: الملفات المشفّرة بلا صفوف لا تُقرأ، لكنها تُحذف فعلياً هنا
        let filesFailed = 0;
        for (const k of keys) {
          await files?.delete(k.storageKey).catch(() => {
            filesFailed += 1;
          });
        }
        res.json({ data: { documentsDeleted: keys.length - filesFailed, filesFailed } });
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
};
