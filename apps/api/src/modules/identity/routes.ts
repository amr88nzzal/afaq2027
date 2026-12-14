import cookieParser from 'cookie-parser';
import { Router, type CookieOptions, type Request, type Response } from 'express';
import {
  acceptInviteSchema,
  changePasswordSchema,
  forgotPasswordSchema,
  loginSchema,
  mfaLoginSchema,
  registerStudentSchema,
  resetPasswordSchema,
  verifyEmailSchema,
  type ApiEnvelope,
  type Session,
  type UserKind,
} from '@afaq/shared';
import type { Db } from '../../db/index.js';
import { AppError } from '../../shared/errors.js';
import { invalidateAuthCache } from './auth-cache.js';
import { actorOf, createAuthenticate } from './middleware.js';
import {
  acceptInvite,
  completeMfaLogin,
  completePasswordReset,
  requestPasswordReset,
  resendVerification,
  verifyEmail,
} from './accounts.service.js';
import { createRateLimit } from './rate-limit.js';
import {
  changePassword,
  getMe,
  login,
  logout,
  refresh,
  registerStudent,
  type AuthSettings,
  type Client,
  type IssuedSession,
} from './service.js';

export const REFRESH_COOKIE = 'afaq_refresh';

export type AuthRouterDeps = {
  db: Db;
  settings: AuthSettings;
  cookieSecure: boolean;
  /** حدود المعدّل؛ تُرفع في الاختبارات */
  loginRateLimit?: { windowMs: number; max: number };
};

const clientOf = (req: Request): Client => ({
  ip: req.ip,
  userAgent: req.headers['user-agent'],
  requestId: req.requestId,
});

export const createAuthRouter = ({
  db,
  settings,
  cookieSecure,
  loginRateLimit = { windowMs: 15 * 60_000, max: 30 },
}: AuthRouterDeps): Router => {
  const router = Router();
  router.use(cookieParser());
  const authenticate = createAuthenticate(db, settings.jwtSecret);
  const limit = createRateLimit(loginRateLimit);
  // طلبات البريد أشد: 10 لكل IP كل 15 دقيقة (الافتراضي)، فلا يُستعمل الخادم لإغراق صناديق الآخرين
  const mailLimit = createRateLimit({
    windowMs: loginRateLimit.windowMs,
    max: Math.max(10, Math.floor(loginRateLimit.max / 3)),
  });
  // التجديد يحدث مع كل فتح للصفحة أو تبويب جديد وكل ربع ساعة، ورمزه عشوائي طويل لا يُخمَّن:
  // له دلو مستقل أوسع، وإلا فإن تصفح 30 صفحة يُخرج المستخدم ويمنعه من الدخول (ويتشاركه موظفو مكتب واحد)
  const refreshLimit = createRateLimit({
    windowMs: loginRateLimit.windowMs,
    max: loginRateLimit.max * 20,
  });

  // الكوكي محصور بمسار المصادقة فلا يُرسل مع بقية الطلبات
  const cookieOptions = (): CookieOptions => ({
    httpOnly: true,
    secure: cookieSecure,
    sameSite: 'strict',
    path: '/api/v1/auth',
    maxAge: settings.refreshTtlDays * 86_400_000,
  });
  const clearCookie = (res: Response) =>
    res.clearCookie(REFRESH_COOKIE, { ...cookieOptions(), maxAge: undefined });

  const sendSession = (res: Response, session: IssuedSession, status = 200) => {
    const { refreshToken, ...rest } = session;
    res.cookie(REFRESH_COOKIE, refreshToken, cookieOptions());
    res.setHeader('Cache-Control', 'no-store');
    const body: ApiEnvelope<Session> = { data: rest };
    res.status(status).json(body);
  };

  const loginFor = (kind: UserKind) =>
    router.post(`/${kind}/login`, limit, async (req, res, next) => {
      try {
        const input = loginSchema.parse(req.body);
        const result = await login(db, settings, kind, input, clientOf(req));
        if ('mfaRequired' in result) {
          res.setHeader('Cache-Control', 'no-store');
          res.json({ data: result });
        } else sendSession(res, result);
      } catch (err) {
        next(err);
      }
    });
  loginFor('staff');
  loginFor('student');

  // الخطوة الثانية لدخول الموظف (TOTP أو رمز استرداد)
  router.post('/staff/login/totp', limit, async (req, res, next) => {
    try {
      const input = mfaLoginSchema.parse(req.body);
      sendSession(res, await completeMfaLogin(db, settings, input, clientOf(req)));
    } catch (err) {
      next(err);
    }
  });

  router.post('/password/forgot', mailLimit, async (req, res, next) => {
    try {
      await requestPasswordReset(db, forgotPasswordSchema.parse(req.body), clientOf(req));
      res.status(202).json({ data: { accepted: true } });
    } catch (err) {
      next(err);
    }
  });

  router.post('/password/reset', limit, async (req, res, next) => {
    try {
      await completePasswordReset(db, resetPasswordSchema.parse(req.body), clientOf(req));
      res.status(204).end();
    } catch (err) {
      next(err);
    }
  });

  router.post('/email/verify', limit, async (req, res, next) => {
    try {
      await verifyEmail(db, verifyEmailSchema.parse(req.body).token, clientOf(req));
      res.status(204).end();
    } catch (err) {
      next(err);
    }
  });

  router.post('/email/resend', mailLimit, authenticate, async (req, res, next) => {
    try {
      const actor = actorOf(req);
      if (actor.kind !== 'student') throw new AppError('FORBIDDEN', 403, 'للطلاب فقط');
      await resendVerification(db, actor.userId, clientOf(req));
      res.status(204).end();
    } catch (err) {
      next(err);
    }
  });

  router.post('/invite/accept', limit, async (req, res, next) => {
    try {
      const input = acceptInviteSchema.parse(req.body);
      sendSession(res, await acceptInvite(db, settings, input, clientOf(req)), 201);
    } catch (err) {
      next(err);
    }
  });

  router.post('/student/register', limit, async (req, res, next) => {
    try {
      const input = registerStudentSchema.parse(req.body);
      sendSession(res, await registerStudent(db, settings, input, clientOf(req)), 201);
    } catch (err) {
      next(err);
    }
  });

  router.post('/refresh', refreshLimit, async (req, res, next) => {
    try {
      const token = req.cookies?.[REFRESH_COOKIE] as string | undefined;
      // زائر بلا جلسة أصلاً (كل فتح للموقع العام): 204 بلا جسم، لا خطأ 401 في وحدة التحكم
      if (!token) {
        res.setHeader('Cache-Control', 'no-store');
        res.status(204).end();
        return;
      }
      try {
        sendSession(res, await refresh(db, settings, token, clientOf(req)));
      } catch (err) {
        clearCookie(res);
        throw err;
      }
    } catch (err) {
      next(err);
    }
  });

  router.post('/logout', async (req, res, next) => {
    try {
      const token = req.cookies?.[REFRESH_COOKIE] as string | undefined;
      if (token) await logout(db, token, clientOf(req));
      clearCookie(res);
      res.status(204).end();
    } catch (err) {
      next(err);
    }
  });

  router.get('/me', authenticate, async (req, res, next) => {
    try {
      res.json({ data: await getMe(db, actorOf(req)) });
    } catch (err) {
      next(err);
    }
  });

  router.post('/change-password', authenticate, async (req, res, next) => {
    try {
      const input = changePasswordSchema.parse(req.body);
      const session = await changePassword(db, settings, actorOf(req), input, clientOf(req));
      invalidateAuthCache(session.user.id);
      sendSession(res, session);
    } catch (err) {
      next(err);
    }
  });

  return router;
};
