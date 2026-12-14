import { Router } from 'express';
import { unsubscribeSchema } from '@afaq/shared';
import type { Db } from '../../db/index.js';
import { AppError } from '../../shared/errors.js';
import { createRateLimit } from '../identity/rate-limit.js';
import { unsubscribeByToken } from './followups.js';

/**
 * إيقاف رسائل المتابعة بلا تسجيل دخول: /api/v1/follow-ups/unsubscribe
 * الرمز في الجسم (من صفحة /unsubscribe) أو في ?t= (زر «إلغاء الاشتراك» في Gmail وYahoo عبر
 * List-Unsubscribe-Post، وجسمه form-urlencoded). POST فقط: فاحصات الروابط في البريد تطلب GET
 * فلا توقف شيئاً بالخطأ.
 */
export const createFollowUpsPublicRouter = (db: Db, jwtSecret: string): Router => {
  const router = Router();
  const limit = createRateLimit({ windowMs: 15 * 60_000, max: 30 });
  router.post('/unsubscribe', limit, async (req, res, next) => {
    try {
      const raw =
        typeof req.query['t'] === 'string'
          ? req.query['t']
          : (req.body as { token?: unknown } | undefined)?.token;
      const { token } = unsubscribeSchema.parse({ token: raw });
      if (!(await unsubscribeByToken(db, jwtSecret, token))) {
        throw new AppError('INVALID_TOKEN', 400, 'الرابط غير صالح');
      }
      res.setHeader('Cache-Control', 'no-store');
      res.status(204).end();
    } catch (err) {
      next(err);
    }
  });
  return router;
};
