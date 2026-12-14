import { Router, type Request, type RequestHandler } from 'express';
import {
  followUpPrefSchema,
  preferencesSchema,
  totpCodeSchema,
  totpDisableSchema,
} from '@afaq/shared';
import type { Db } from '../../db/index.js';
import { withActor, type Ctx } from '../../db/context.js';
import { AppError } from '../../shared/errors.js';
import { createLinkCode, telegramStatus, unlinkTelegram } from '../notifications/telegram.js';
import { followUpsEnabledFor, setFollowUpsEnabled } from '../conversion/followups.js';
import {
  disableTotp,
  enableTotp,
  regenerateRecoveryCodes,
  startTotpSetup,
  totpOverview,
  updatePreferences,
} from './accounts.service.js';
import { actorOf, createAuthenticate, requireKind } from './middleware.js';
import { createRateLimit } from './rate-limit.js';
import type { AuthSettings } from './service.js';

export type AccountRouterDeps = {
  db: Db;
  settings: AuthSettings;
  /** اسم البوت (بلا @)؛ غيابه = تيليجرام غير متاح */
  telegramBotUsername?: string;
};

/** حساب المستخدم الحالي (طالب أو موظف): /api/v1/account/* */
export const createAccountRouter = ({
  db,
  settings,
  telegramBotUsername,
}: AccountRouterDeps): Router => {
  const router = Router();
  router.use(createAuthenticate(db, settings.jwtSecret));
  // محاولات رموز TOTP ورموز الربط محدودة لكل IP
  const codeLimit = createRateLimit({ windowMs: 15 * 60_000, max: 30 });
  const staffOnly = requireKind('staff');
  const handle =
    (
      fn: (ctx: Ctx, req: Request, userId: string) => Promise<unknown>,
      status = 200,
    ): RequestHandler =>
    async (req, res, next) => {
      try {
        const actor = actorOf(req);
        const result = await withActor(db, actor, (ctx) => fn(ctx, req, actor.userId));
        res.setHeader('Cache-Control', 'no-store');
        if (status === 204) res.status(204).end();
        else res.status(status).json({ data: result });
      } catch (err) {
        next(err);
      }
    };

  router.patch(
    '/preferences',
    handle(async (ctx, req, userId) => {
      await updatePreferences(ctx, userId, preferencesSchema.parse(req.body));
      return null;
    }, 204),
  );

  // تذكيرات المتابعة (للطالب): تشغيل أو إيقاف
  const studentOnly = requireKind('student');
  router.get(
    '/follow-ups',
    studentOnly,
    handle(async (ctx, _req, userId) => ({ enabled: await followUpsEnabledFor(ctx, userId) })),
  );
  router.put(
    '/follow-ups',
    studentOnly,
    handle(async (ctx, req, userId) => {
      await setFollowUpsEnabled(ctx, userId, followUpPrefSchema.parse(req.body).enabled);
      return null;
    }, 204),
  );

  router.get(
    '/telegram',
    handle((ctx, _req, userId) => telegramStatus(ctx, userId, !!telegramBotUsername)),
  );
  router.post(
    '/telegram/link',
    codeLimit,
    handle((ctx, _req, userId) => {
      if (!telegramBotUsername) {
        throw new AppError('TELEGRAM_UNAVAILABLE', 503, 'إشعارات تيليجرام غير مهيأة');
      }
      return createLinkCode(ctx, userId, telegramBotUsername);
    }, 201),
  );
  router.delete(
    '/telegram',
    handle(async (ctx, _req, userId) => {
      await unlinkTelegram(ctx, userId);
      return null;
    }, 204),
  );

  router.get(
    '/totp',
    staffOnly,
    handle((ctx, _req, userId) => totpOverview(ctx, userId, !!settings.secretBox)),
  );
  router.post(
    '/totp/setup',
    staffOnly,
    handle((ctx, _req, userId) => startTotpSetup(ctx, userId, settings.secretBox)),
  );
  router.post(
    '/totp/enable',
    staffOnly,
    codeLimit,
    handle((ctx, req, userId) =>
      enableTotp(ctx, userId, totpCodeSchema.parse(req.body).code, settings.secretBox),
    ),
  );
  router.post(
    '/totp/disable',
    staffOnly,
    codeLimit,
    handle(async (ctx, req, userId) => {
      await disableTotp(
        ctx,
        userId,
        totpDisableSchema.parse(req.body),
        settings.secretBox,
        !!settings.requireAdminTotp,
      );
      return null;
    }, 204),
  );
  router.post(
    '/totp/recovery-codes',
    staffOnly,
    codeLimit,
    handle((ctx, req, userId) =>
      regenerateRecoveryCodes(ctx, userId, totpCodeSchema.parse(req.body).code, settings.secretBox),
    ),
  );

  return router;
};
