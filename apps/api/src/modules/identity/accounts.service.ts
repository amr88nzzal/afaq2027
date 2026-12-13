import { randomBytes } from 'node:crypto';
import { sql } from 'kysely';
import QRCode from 'qrcode';
import {
  BRAND_NAME,
  PRIVACY_VERSION,
  RECOVERY_CODE,
  type AcceptInviteInput,
  type ForgotPasswordInput,
  type InviteStudentInput,
  type MfaLoginInput,
  type RecoveryCodes,
  type ResetPasswordInput,
  type TotpSetup,
} from '@afaq/shared';
import type { Db } from '../../db/index.js';
import { audit, withActor, type Actor, type Ctx } from '../../db/context.js';
import { AppError } from '../../shared/errors.js';
import type { SecretBox } from '../../shared/secrets.js';
import { enqueueNotification } from '../notifications/outbox.js';
import { consumeAccountToken, issueAccountToken, lastTokenAt } from './account-tokens.js';
import { invalidateAuthCache } from './auth-cache.js';
import { checkPasswordPolicy, hashPassword, verifyPassword } from './password.js';
import {
  isAdminUser,
  issueSession,
  LOCK_MINUTES,
  MAX_FAILED_LOGINS,
  passwordPolicyError,
  type AuthSettings,
  type Client,
  type IssuedSession,
} from './service.js';
import { sha256, verifyMfaToken } from './tokens.js';
import { generateRecoveryCodes, generateTotpSecret, otpauthUrl, verifyTotp } from './totp.js';

/** لا يُطلب رابط جديد لنفس الحساب قبل مرور دقيقة */
export const RESEND_COOLDOWN_MS = 60_000;

const systemActor = (client: Client, userId: string | null = null): Actor => ({
  kind: 'system',
  userId,
  requestId: client.requestId,
  ip: client.ip,
});

const invalidToken = () =>
  new AppError('INVALID_TOKEN', 400, 'الرابط غير صالح أو منتهٍ، اطلب رابطاً جديداً');

const revokeSessions = (ctx: Ctx, userId: string) =>
  ctx.trx
    .updateTable('refreshTokens')
    .set({ revokedAt: new Date() })
    .where('userId', '=', userId)
    .where('revokedAt', 'is', null)
    .execute();

// ───────────── استعادة كلمة المرور ─────────────

/**
 * يرسل رابط الاستعادة إن وُجد الحساب ونشط، والرد نفسه دائماً (لا يكشف وجود البريد).
 * Always the same response; never reveals whether the account exists.
 */
export const requestPasswordReset = async (
  db: Db,
  input: ForgotPasswordInput,
  client: Client,
): Promise<void> => {
  await withActor(db, systemActor(client), async (ctx) => {
    const user = await ctx.trx
      .selectFrom('users')
      .select(['id', 'status'])
      .where('email', '=', input.email)
      .where('kind', '=', input.kind)
      .executeTakeFirst();
    if (!user || user.status !== 'active') {
      await audit(ctx, {
        action: 'password_reset_requested',
        entity: 'auth',
        after: { kind: input.kind, sent: false },
      });
      return;
    }
    const last = await lastTokenAt(ctx, user.id, 'password_reset');
    if (last && Date.now() - last.getTime() < RESEND_COOLDOWN_MS) return;
    const { path } = await issueAccountToken(ctx, user.id, 'password_reset');
    await enqueueNotification(ctx, user.id, 'password_reset', { path });
    await audit(ctx, {
      action: 'password_reset_requested',
      entity: 'users',
      entityId: user.id,
      actorId: null,
    });
  });
};

/**
 * تعيين كلمة مرور بالرابط: يفك القفل ويؤكد البريد (الرابط وصل إليه) ويبطل كل الجلسات.
 * Resetting also unlocks the account, marks the email verified and revokes all sessions.
 */
export const completePasswordReset = async (
  db: Db,
  input: ResetPasswordInput,
  client: Client,
): Promise<void> => {
  const outcome = await withActor(db, systemActor(client), async (ctx) => {
    const used = await consumeAccountToken(ctx, input.token, 'password_reset');
    if (!used) return { error: invalidToken() } as const;
    const user = await ctx.trx
      .selectFrom('users')
      .select(['id', 'email', 'status', 'emailVerifiedAt'])
      .where('id', '=', used.userId)
      .forUpdate()
      .executeTakeFirstOrThrow();
    if (user.status !== 'active') return { error: invalidToken() } as const;
    const problem = checkPasswordPolicy(input.password, user.email);
    // التوكن لم يُستهلك فعلاً إن رُفضت كلمة المرور: نتراجع عن المعاملة
    if (problem) throw passwordPolicyError(problem);
    await ctx.trx
      .updateTable('users')
      .set({
        passwordHash: await hashPassword(input.password),
        mustChangePassword: false,
        failedLogins: 0,
        lockedUntil: null,
        emailVerifiedAt: user.emailVerifiedAt ?? new Date(),
        updatedAt: sql`now()`,
      })
      .where('id', '=', user.id)
      .execute();
    await revokeSessions(ctx, user.id);
    await audit(ctx, {
      action: 'password_reset_completed',
      entity: 'users',
      entityId: user.id,
      actorId: user.id,
    });
    await enqueueNotification(ctx, user.id, 'password_changed');
    return { userId: user.id } as const;
  });
  if ('error' in outcome) throw outcome.error;
  invalidateAuthCache(outcome.userId);
};

// ───────────── تأكيد البريد ─────────────

export const verifyEmail = async (db: Db, token: string, client: Client): Promise<void> => {
  const ok = await withActor(db, systemActor(client), async (ctx) => {
    const used = await consumeAccountToken(ctx, token, 'email_verify');
    if (!used) return false;
    await ctx.trx
      .updateTable('users')
      .set({ emailVerifiedAt: sql`coalesce(email_verified_at, now())` })
      .where('id', '=', used.userId)
      .execute();
    await audit(ctx, {
      action: 'email_verified',
      entity: 'users',
      entityId: used.userId,
      actorId: used.userId,
    });
    return true;
  });
  if (!ok) throw invalidToken();
};

/** إعادة إرسال رابط التأكيد للطالب الحالي (مرة كل دقيقة) */
export const resendVerification = async (db: Db, userId: string, client: Client): Promise<void> => {
  await withActor(db, systemActor(client, userId), async (ctx) => {
    const user = await ctx.trx
      .selectFrom('users')
      .select(['id', 'emailVerifiedAt'])
      .where('id', '=', userId)
      .executeTakeFirstOrThrow();
    if (user.emailVerifiedAt) {
      throw new AppError('ALREADY_VERIFIED', 409, 'البريد مؤكَّد مسبقاً');
    }
    const last = await lastTokenAt(ctx, userId, 'email_verify');
    if (last && Date.now() - last.getTime() < RESEND_COOLDOWN_MS) {
      throw new AppError('RATE_LIMITED', 429, 'انتظر دقيقة قبل طلب رابط جديد');
    }
    const { path } = await issueAccountToken(ctx, userId, 'email_verify');
    await enqueueNotification(ctx, userId, 'email_verify', { path });
  });
};

// ───────────── دعوة طالب ─────────────

/** كلمة مرور عشوائية لا يعرفها أحد حتى يقبل الطالب الدعوة */
const unusablePasswordHash = () => hashPassword(randomBytes(32).toString('base64url'));

/** الموظف ينشئ حساب طالب ويرسل له دعوة لاختيار كلمة المرور */
export const inviteStudent = async (
  ctx: Ctx,
  input: InviteStudentInput,
): Promise<{ id: string }> => {
  const created = await ctx.trx
    .insertInto('users')
    .values({
      kind: 'student',
      email: input.email,
      fullName: input.fullName,
      phone: input.phone || null,
      passwordHash: await unusablePasswordHash(),
      locale: input.locale,
      invitedAt: new Date(),
    })
    .onConflict((oc) => oc.column('email').doNothing())
    .returning('id')
    .executeTakeFirst();
  if (!created) throw new AppError('EMAIL_TAKEN', 409, 'هذا البريد مسجّل مسبقاً');
  const { path } = await issueAccountToken(ctx, created.id, 'invite', ctx.actor.userId ?? null);
  await enqueueNotification(ctx, created.id, 'student_invite', { path });
  await audit(ctx, { action: 'invite_sent', entity: 'users', entityId: created.id });
  return created;
};

/** الدعوة معلّقة: دُعي ولم يقبل ولم يدخل قط */
export const isInvitePending = async (ctx: Ctx, userId: string): Promise<boolean> => {
  const row = await ctx.trx
    .selectFrom('users')
    .select(['invitedAt', 'lastLoginAt', 'kind'])
    .where('id', '=', userId)
    .executeTakeFirst();
  if (!row || row.kind !== 'student' || !row.invitedAt || row.lastLoginAt) return false;
  const accepted = await ctx.trx
    .selectFrom('accountTokens')
    .select('id')
    .where('userId', '=', userId)
    .where('purpose', '=', 'invite')
    .where('usedAt', 'is not', null)
    .executeTakeFirst();
  return !accepted;
};

export const resendInvite = async (ctx: Ctx, userId: string): Promise<void> => {
  const user = await ctx.trx
    .selectFrom('users')
    .select(['id', 'status'])
    .where('id', '=', userId)
    .where('kind', '=', 'student')
    .executeTakeFirst();
  if (!user) throw new AppError('NOT_FOUND', 404, 'العنصر غير موجود');
  if (user.status !== 'active' || !(await isInvitePending(ctx, userId))) {
    throw new AppError('INVITE_NOT_PENDING', 409, 'لا توجد دعوة معلّقة لهذا الطالب');
  }
  const last = await lastTokenAt(ctx, userId, 'invite');
  if (last && Date.now() - last.getTime() < RESEND_COOLDOWN_MS) {
    throw new AppError('RATE_LIMITED', 429, 'انتظر دقيقة قبل إعادة الإرسال');
  }
  const { path } = await issueAccountToken(ctx, userId, 'invite', ctx.actor.userId ?? null);
  await enqueueNotification(ctx, userId, 'student_invite', { path });
  await audit(ctx, { action: 'invite_resent', entity: 'users', entityId: userId });
};

/**
 * تفعيل حساب طالب أو تعطيله (شاشة الطلاب). التعطيل يُنهي جلساته فوراً.
 * يقتصر على kind = 'student': حسابات الموظفين تُدار من شاشة «الموظفون» (users.manage).
 * التغيير يُسجَّل في التدقيق عبر مشغّل users_audit.
 */
export const setStudentStatus = async (
  ctx: Ctx,
  userId: string,
  status: 'active' | 'disabled',
): Promise<void> => {
  const updated = await ctx.trx
    .updateTable('users')
    .set({ status, updatedAt: sql`now()` })
    .where('id', '=', userId)
    .where('kind', '=', 'student')
    // الحساب الممسوح لا يُفعَّل (والقاعدة ترفضه أيضاً)
    .where('erasedAt', 'is', null)
    .returning('id')
    .executeTakeFirst();
  if (!updated) throw new AppError('NOT_FOUND', 404, 'العنصر غير موجود');
  if (status === 'disabled') {
    await ctx.trx
      .updateTable('refreshTokens')
      .set({ revokedAt: new Date() })
      .where('userId', '=', userId)
      .where('revokedAt', 'is', null)
      .execute();
  }
  invalidateAuthCache(userId);
};

/** قبول الدعوة: كلمة مرور + موافقة الخصوصية، ثم جلسة مباشرة */
export const acceptInvite = async (
  db: Db,
  settings: AuthSettings,
  input: AcceptInviteInput,
  client: Client,
): Promise<IssuedSession> => {
  const outcome = await withActor(db, systemActor(client), async (ctx) => {
    const used = await consumeAccountToken(ctx, input.token, 'invite');
    if (!used) return { error: invalidToken() } as const;
    const user = await ctx.trx
      .selectFrom('users')
      .select(['id', 'kind', 'email', 'status', 'permissionsVersion'])
      .where('id', '=', used.userId)
      .forUpdate()
      .executeTakeFirstOrThrow();
    if (user.status !== 'active' || user.kind !== 'student')
      return { error: invalidToken() } as const;
    const problem = checkPasswordPolicy(input.password, user.email);
    if (problem) throw passwordPolicyError(problem);
    await ctx.trx
      .updateTable('users')
      .set({
        passwordHash: await hashPassword(input.password),
        mustChangePassword: false,
        emailVerifiedAt: sql`coalesce(email_verified_at, now())`,
        privacyAcceptedAt: new Date(),
        privacyVersion: PRIVACY_VERSION,
        lastLoginAt: new Date(),
        updatedAt: sql`now()`,
      })
      .where('id', '=', user.id)
      .execute();
    await audit(ctx, {
      action: 'invite_accepted',
      entity: 'users',
      entityId: user.id,
      actorId: user.id,
    });
    return { session: await issueSession(ctx, settings, user, client) } as const;
  });
  if ('error' in outcome) throw outcome.error;
  return outcome.session;
};

// ───────────── التفضيلات ─────────────

export const updatePreferences = async (
  ctx: Ctx,
  userId: string,
  input: { locale: 'ar' | 'en' },
): Promise<void> => {
  await ctx.trx
    .updateTable('users')
    .set({ locale: input.locale })
    .where('id', '=', userId)
    .execute();
};

// ───────────── التحقق الثنائي (TOTP) ─────────────

const needBox = (box: SecretBox | undefined): SecretBox => {
  if (!box) throw new AppError('TOTP_UNAVAILABLE', 503, 'التحقق الثنائي غير مهيأ على الخادم');
  return box;
};
const secretContext = (userId: string) => `totp:${userId}`;

/**
 * يبدأ الإعداد: سر جديد مشفّر يحل محل أي إعداد لم يُؤكَّد، ولا يُفعَّل قبل رمز صحيح.
 * Starts enrollment; the secret is not active until a valid code confirms it.
 */
export const startTotpSetup = async (
  ctx: Ctx,
  userId: string,
  box: SecretBox | undefined,
): Promise<TotpSetup> => {
  const sealer = needBox(box);
  const user = await ctx.trx
    .selectFrom('users')
    .select(['email', 'totpEnabledAt'])
    .where('id', '=', userId)
    .executeTakeFirstOrThrow();
  if (user.totpEnabledAt) throw new AppError('TOTP_ALREADY_ENABLED', 409, 'التحقق الثنائي مفعّل');
  const secret = generateTotpSecret();
  await ctx.trx
    .updateTable('users')
    .set({ totpSecret: sealer.seal(secret, secretContext(userId)), totpLastStep: null })
    .where('id', '=', userId)
    .execute();
  const url = otpauthUrl(secret, user.email, BRAND_NAME.en);
  const qrSvg = await QRCode.toString(url, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' });
  return { secret, otpauthUrl: url, qrSvg };
};

const storeRecoveryCodes = async (ctx: Ctx, userId: string): Promise<string[]> => {
  const codes = generateRecoveryCodes();
  await ctx.trx.deleteFrom('totpRecoveryCodes').where('userId', '=', userId).execute();
  await ctx.trx
    .insertInto('totpRecoveryCodes')
    .values(codes.map((c) => ({ userId, codeHash: sha256(c) })))
    .execute();
  return codes;
};

const loadSecret = async (ctx: Ctx, userId: string, box: SecretBox | undefined) => {
  const user = await ctx.trx
    .selectFrom('users')
    .select(['totpSecret', 'totpEnabledAt', 'totpLastStep', 'passwordHash'])
    .where('id', '=', userId)
    .forUpdate()
    .executeTakeFirstOrThrow();
  const secret = user.totpSecret ? needBox(box).open(user.totpSecret, secretContext(userId)) : null;
  return {
    secret,
    enabled: !!user.totpEnabledAt,
    lastStep: user.totpLastStep === null ? null : Number(user.totpLastStep),
    passwordHash: user.passwordHash,
  };
};

const wrongCode = () => new AppError('INVALID_CODE', 400, 'الرمز غير صحيح');

/** تأكيد الإعداد برمز صحيح: يفعّل ويعيد رموز الاسترداد مرة واحدة */
export const enableTotp = async (
  ctx: Ctx,
  userId: string,
  code: string,
  box: SecretBox | undefined,
): Promise<RecoveryCodes> => {
  const t = await loadSecret(ctx, userId, box);
  if (t.enabled) throw new AppError('TOTP_ALREADY_ENABLED', 409, 'التحقق الثنائي مفعّل');
  if (!t.secret) throw new AppError('TOTP_NOT_STARTED', 409, 'ابدأ الإعداد أولاً');
  const step = verifyTotp(t.secret, code, t.lastStep);
  if (step === null) throw wrongCode();
  await ctx.trx
    .updateTable('users')
    .set({ totpEnabledAt: new Date(), totpLastStep: step })
    .where('id', '=', userId)
    .execute();
  const codes = await storeRecoveryCodes(ctx, userId);
  await audit(ctx, { action: 'totp_enabled', entity: 'users', entityId: userId });
  await enqueueNotification(ctx, userId, 'totp_changed', { enabled: true });
  invalidateAuthCache(userId);
  return { codes };
};

/** الإيقاف بكلمة المرور ورمز حالي؛ ممنوع لمدير النظام حين تشترطه السياسة */
export const disableTotp = async (
  ctx: Ctx,
  userId: string,
  input: { password: string; code: string },
  box: SecretBox | undefined,
  requireAdminTotp: boolean,
): Promise<void> => {
  if (requireAdminTotp && (await isAdminUser(ctx, userId))) {
    throw new AppError('TOTP_REQUIRED', 409, 'التحقق الثنائي إلزامي لمدير النظام');
  }
  const t = await loadSecret(ctx, userId, box);
  if (!t.enabled || !t.secret)
    throw new AppError('TOTP_NOT_ENABLED', 409, 'التحقق الثنائي غير مفعّل');
  if (!(await verifyPassword(t.passwordHash, input.password))) {
    throw new AppError('INVALID_CREDENTIALS', 400, 'كلمة المرور غير صحيحة');
  }
  if (verifyTotp(t.secret, input.code, t.lastStep) === null) throw wrongCode();
  await ctx.trx
    .updateTable('users')
    .set({ totpSecret: null, totpEnabledAt: null, totpLastStep: null })
    .where('id', '=', userId)
    .execute();
  await ctx.trx.deleteFrom('totpRecoveryCodes').where('userId', '=', userId).execute();
  await audit(ctx, { action: 'totp_disabled', entity: 'users', entityId: userId });
  await enqueueNotification(ctx, userId, 'totp_changed', { enabled: false });
  invalidateAuthCache(userId);
};

export const regenerateRecoveryCodes = async (
  ctx: Ctx,
  userId: string,
  code: string,
  box: SecretBox | undefined,
): Promise<RecoveryCodes> => {
  const t = await loadSecret(ctx, userId, box);
  if (!t.enabled || !t.secret)
    throw new AppError('TOTP_NOT_ENABLED', 409, 'التحقق الثنائي غير مفعّل');
  const step = verifyTotp(t.secret, code, t.lastStep);
  if (step === null) throw wrongCode();
  await ctx.trx.updateTable('users').set({ totpLastStep: step }).where('id', '=', userId).execute();
  const codes = await storeRecoveryCodes(ctx, userId);
  await audit(ctx, { action: 'recovery_codes_regenerated', entity: 'users', entityId: userId });
  return { codes };
};

export const totpOverview = async (
  ctx: Ctx,
  userId: string,
  available: boolean,
): Promise<{ available: boolean; enabled: boolean; recoveryCodesLeft: number }> => {
  const user = await ctx.trx
    .selectFrom('users')
    .select('totpEnabledAt')
    .where('id', '=', userId)
    .executeTakeFirstOrThrow();
  const left = await ctx.trx
    .selectFrom('totpRecoveryCodes')
    .select((eb) => eb.fn.countAll<string>().as('n'))
    .where('userId', '=', userId)
    .where('usedAt', 'is', null)
    .executeTakeFirstOrThrow();
  return { available, enabled: !!user.totpEnabledAt, recoveryCodesLeft: Number(left.n) };
};

/**
 * الخطوة الثانية للدخول: رمز TOTP أو رمز استرداد. الفشل يُحسب ضمن قفل الحساب نفسه.
 * Second login step; failures count toward the same account lockout.
 */
export const completeMfaLogin = async (
  db: Db,
  settings: AuthSettings,
  input: MfaLoginInput,
  client: Client,
): Promise<IssuedSession> => {
  const userId = await verifyMfaToken(input.mfaToken, settings.jwtSecret);
  if (!userId) throw new AppError('MFA_EXPIRED', 401, 'انتهت مهلة التحقق، سجّل الدخول مجدداً');
  const outcome = await withActor(db, systemActor(client), async (ctx) => {
    const user = await ctx.trx
      .selectFrom('users')
      .select(['id', 'kind', 'status', 'lockedUntil', 'failedLogins', 'permissionsVersion'])
      .where('id', '=', userId)
      .forUpdate()
      .executeTakeFirst();
    if (!user || user.status !== 'active' || user.kind !== 'staff') {
      return {
        error: new AppError('MFA_EXPIRED', 401, 'انتهت مهلة التحقق، سجّل الدخول مجدداً'),
      } as const;
    }
    if (user.lockedUntil && user.lockedUntil > new Date()) {
      await audit(ctx, { action: 'login_blocked', entity: 'users', entityId: user.id });
      return {
        error: new AppError('ACCOUNT_LOCKED', 423, 'الحساب مقفل مؤقتاً بسبب محاولات فاشلة', {
          until: user.lockedUntil.toISOString(),
        }),
      } as const;
    }
    const t = await loadSecret(ctx, user.id, settings.secretBox);
    if (!t.enabled || !t.secret) {
      return {
        error: new AppError('MFA_EXPIRED', 401, 'انتهت مهلة التحقق، سجّل الدخول مجدداً'),
      } as const;
    }
    let method: 'totp' | 'recovery' | null = null;
    if (RECOVERY_CODE.test(input.code)) {
      const rc = await ctx.trx
        .updateTable('totpRecoveryCodes')
        .set({ usedAt: new Date() })
        .where('userId', '=', user.id)
        .where('codeHash', '=', sha256(input.code))
        .where('usedAt', 'is', null)
        .returning('id')
        .executeTakeFirst();
      if (rc) method = 'recovery';
    } else {
      const step = verifyTotp(t.secret, input.code, t.lastStep);
      if (step !== null) {
        method = 'totp';
        await ctx.trx
          .updateTable('users')
          .set({ totpLastStep: step })
          .where('id', '=', user.id)
          .execute();
      }
    }
    if (!method) {
      const failed = user.failedLogins + 1;
      const lock = failed >= MAX_FAILED_LOGINS;
      await ctx.trx
        .updateTable('users')
        .set({
          failedLogins: lock ? 0 : failed,
          lockedUntil: lock ? new Date(Date.now() + LOCK_MINUTES * 60_000) : null,
        })
        .where('id', '=', user.id)
        .execute();
      await audit(ctx, {
        action: lock ? 'account_locked' : 'mfa_failed',
        entity: 'users',
        entityId: user.id,
        actorId: null,
        after: { failed },
      });
      return { error: wrongCode() } as const;
    }
    await ctx.trx
      .updateTable('users')
      .set({ failedLogins: 0, lockedUntil: null, lastLoginAt: new Date() })
      .where('id', '=', user.id)
      .execute();
    await audit(ctx, {
      action: 'login',
      entity: 'users',
      entityId: user.id,
      actorId: user.id,
      after: { mfa: method },
    });
    return { session: await issueSession(ctx, settings, user, client) } as const;
  });
  if ('error' in outcome) throw outcome.error;
  return outcome.session;
};
