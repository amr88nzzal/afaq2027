import { randomUUID } from 'node:crypto';
import { sql } from 'kysely';
import {
  PERMISSIONS,
  PRIVACY_VERSION,
  type ChangePasswordInput,
  type MfaChallenge,
  type LoginInput,
  type Me,
  type Permission,
  type RegisterStudentInput,
  type Session,
  type UserKind,
} from '@afaq/shared';
import type { Db } from '../../db/index.js';
import { audit, withActor, type Actor, type Ctx } from '../../db/context.js';
import { AppError } from '../../shared/errors.js';
import type { SecretBox } from '../../shared/secrets.js';
import { enqueueNotification } from '../notifications/outbox.js';
import { issueAccountToken } from './account-tokens.js';
import { authPolicy, invalidateAuthCache } from './auth-cache.js';
import { checkPasswordPolicy, dummyVerify, hashPassword, verifyPassword } from './password.js';
import { generateOpaqueToken, sha256, signAccessToken, signMfaToken } from './tokens.js';

export const MAX_FAILED_LOGINS = 10;
export const LOCK_MINUTES = 15;

export type AuthSettings = {
  jwtSecret: string;
  accessTtlSeconds: number;
  refreshTtlDays: number;
  /** مدير النظام ملزم بالتحقق الثنائي (REQUIRE_ADMIN_TOTP)؛ الافتراضي لا */
  requireAdminTotp?: boolean;
  /** تشفير سر TOTP؛ غيابه = إعداد التحقق الثنائي يرد 503 */
  secretBox?: SecretBox;
};

export const MFA_TOKEN_TTL_SECONDS = 300;

export type Client = { ip?: string; userAgent?: string; requestId?: string };

export type IssuedSession = Session & { refreshToken: string };

const invalidCredentials = () =>
  new AppError('INVALID_CREDENTIALS', 401, 'البريد أو كلمة المرور غير صحيحة');

const systemActor = (client: Client, userId: string | null = null): Actor => ({
  kind: 'system',
  userId,
  requestId: client.requestId,
  ip: client.ip,
});

export const passwordPolicyError = (problem: string) =>
  new AppError('WEAK_PASSWORD', 400, 'كلمة المرور لا تحقق السياسة', { reason: problem });

/** صلاحيات المستخدم: مدير النظام (دور admin) يملك الكتالوج كاملاً */
export const loadPermissions = async (ctx: Ctx, userId: string): Promise<Permission[]> => {
  const roles = await ctx.trx
    .selectFrom('userRoles')
    .innerJoin('roles', 'roles.id', 'userRoles.roleId')
    .select(['roles.id', 'roles.key', 'roles.isSystem'])
    .where('userRoles.userId', '=', userId)
    .execute();
  if (roles.some((r) => r.isSystem && r.key === 'admin')) return [...PERMISSIONS];
  if (roles.length === 0) return [];
  const rows = await ctx.trx
    .selectFrom('rolePermissions')
    .select('permission')
    .distinct()
    .where(
      'roleId',
      'in',
      roles.map((r) => r.id),
    )
    .execute();
  const known = new Set<string>(PERMISSIONS);
  return rows.map((r) => r.permission).filter((p): p is Permission => known.has(p));
};

export const isAdminUser = async (ctx: Ctx, userId: string): Promise<boolean> =>
  !!(await ctx.trx
    .selectFrom('userRoles')
    .innerJoin('roles', 'roles.id', 'userRoles.roleId')
    .select('roles.id')
    .where('userRoles.userId', '=', userId)
    .where('roles.key', '=', 'admin')
    .where('roles.isSystem', '=', true)
    .executeTakeFirst());

/** مدير نظام بلا TOTP مفعّل، والسياسة تشترطه */
export const mfaSetupRequiredFor = (totpEnabled: boolean, isAdmin: boolean): boolean =>
  authPolicy.requireAdminTotp && isAdmin && !totpEnabled;

export const loadMe = async (ctx: Ctx, userId: string): Promise<Me> => {
  const user = await ctx.trx
    .selectFrom('users')
    .select([
      'id',
      'kind',
      'email',
      'fullName',
      'mustChangePassword',
      'locale',
      'emailVerifiedAt',
      'totpEnabledAt',
    ])
    .where('id', '=', userId)
    .executeTakeFirstOrThrow();
  const staff = user.kind === 'staff';
  const totpEnabled = !!user.totpEnabledAt;
  return {
    id: user.id,
    kind: user.kind,
    email: user.email,
    fullName: user.fullName,
    mustChangePassword: user.mustChangePassword,
    locale: user.locale,
    emailVerified: !!user.emailVerifiedAt,
    totpEnabled,
    mfaSetupRequired: staff && mfaSetupRequiredFor(totpEnabled, await isAdminUser(ctx, userId)),
    permissions: staff ? await loadPermissions(ctx, userId) : [],
  };
};

export const issueSession = async (
  ctx: Ctx,
  settings: AuthSettings,
  user: { id: string; kind: UserKind; permissionsVersion: number },
  client: Client,
  familyId: string = randomUUID(),
): Promise<IssuedSession> => {
  const { token, hash } = generateOpaqueToken();
  await ctx.trx
    .insertInto('refreshTokens')
    .values({
      userId: user.id,
      familyId,
      tokenHash: hash,
      expiresAt: new Date(Date.now() + settings.refreshTtlDays * 86_400_000),
      ip: client.ip?.slice(0, 64) ?? null,
      userAgent: client.userAgent?.slice(0, 300) ?? null,
    })
    .execute();
  const accessToken = await signAccessToken(
    { userId: user.id, kind: user.kind, permissionsVersion: user.permissionsVersion },
    settings.jwtSecret,
    settings.accessTtlSeconds,
  );
  return {
    accessToken,
    expiresIn: settings.accessTtlSeconds,
    refreshToken: token,
    user: await loadMe(ctx, user.id),
  };
};

/**
 * الدخول لنوع محدد: الطالب لا يدخل من بوابة الموظفين والعكس، والرسالة موحّدة.
 * Login for one kind; errors never reveal whether the account exists.
 */
export const login = async (
  db: Db,
  settings: AuthSettings,
  kind: UserKind,
  input: LoginInput,
  client: Client,
): Promise<IssuedSession | MfaChallenge> => {
  // الفشل يُسجَّل في معاملة مستقلة حتى لا يضيع مع رمي الخطأ
  const outcome = await withActor(db, systemActor(client), async (ctx) => {
    const user = await ctx.trx
      .selectFrom('users')
      .selectAll()
      .where('email', '=', input.email)
      .where('kind', '=', kind)
      .forUpdate()
      .executeTakeFirst();
    if (!user) {
      await dummyVerify(input.password);
      await audit(ctx, {
        action: 'login_failed',
        entity: 'auth',
        after: { kind, reason: 'unknown_account' },
      });
      return { error: invalidCredentials() } as const;
    }
    if (user.lockedUntil && user.lockedUntil > new Date()) {
      await audit(ctx, { action: 'login_blocked', entity: 'users', entityId: user.id });
      return {
        error: new AppError('ACCOUNT_LOCKED', 423, 'الحساب مقفل مؤقتاً بسبب محاولات فاشلة', {
          until: user.lockedUntil.toISOString(),
        }),
      } as const;
    }
    const ok = await verifyPassword(user.passwordHash, input.password);
    if (!ok) {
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
        action: lock ? 'account_locked' : 'login_failed',
        entity: 'users',
        entityId: user.id,
        actorId: null,
        after: { failed },
      });
      return { error: invalidCredentials() } as const;
    }
    if (user.status !== 'active') {
      await audit(ctx, { action: 'login_disabled', entity: 'users', entityId: user.id });
      return { error: invalidCredentials() } as const;
    }
    // التحقق الثنائي: لا جلسة قبل الرمز؛ عدّاد الفشل لا يُصفَّر بعد
    if (user.kind === 'staff' && user.totpEnabledAt) {
      await audit(ctx, {
        action: 'mfa_challenge',
        entity: 'users',
        entityId: user.id,
        actorId: user.id,
      });
      const mfaToken = await signMfaToken(user.id, settings.jwtSecret, MFA_TOKEN_TTL_SECONDS);
      return {
        challenge: { mfaRequired: true, mfaToken, expiresIn: MFA_TOKEN_TTL_SECONDS },
      } as const;
    }
    await ctx.trx
      .updateTable('users')
      .set({ failedLogins: 0, lockedUntil: null, lastLoginAt: new Date() })
      .where('id', '=', user.id)
      .execute();
    await audit(ctx, { action: 'login', entity: 'users', entityId: user.id, actorId: user.id });
    return { session: await issueSession(ctx, settings, user, client) } as const;
  });
  if ('error' in outcome) throw outcome.error;
  if (outcome.challenge) return outcome.challenge;
  return outcome.session as IssuedSession;
};

/** تسجيل طالب جديد ثم إصدار جلسة له */
export const registerStudent = async (
  db: Db,
  settings: AuthSettings,
  input: RegisterStudentInput,
  client: Client,
): Promise<IssuedSession> => {
  const problem = checkPasswordPolicy(input.password, input.email);
  if (problem) throw passwordPolicyError(problem);
  const passwordHash = await hashPassword(input.password);
  return withActor(db, systemActor(client), async (ctx) => {
    const created = await ctx.trx
      .insertInto('users')
      .values({
        kind: 'student',
        email: input.email,
        fullName: input.fullName,
        phone: input.phone || null,
        passwordHash,
        locale: input.locale,
        privacyAcceptedAt: new Date(),
        privacyVersion: PRIVACY_VERSION,
      })
      .onConflict((oc) => oc.column('email').doNothing())
      .returning(['id', 'kind', 'permissionsVersion'])
      .executeTakeFirst();
    if (!created) {
      throw new AppError('EMAIL_TAKEN', 409, 'هذا البريد مسجّل مسبقاً');
    }
    await audit(ctx, {
      action: 'register',
      entity: 'users',
      entityId: created.id,
      actorId: created.id,
    });
    const { path } = await issueAccountToken(ctx, created.id, 'email_verify');
    await enqueueNotification(ctx, created.id, 'email_verify', { path });
    return issueSession(ctx, settings, created, client);
  });
};

/**
 * تدوير توكن التحديث. إعادة استعمال توكن مُستبدَل = سرقة محتملة، فتُبطل السلسلة كلها.
 * Rotation; reuse of a replaced token revokes the whole family.
 */
export const refresh = async (
  db: Db,
  settings: AuthSettings,
  token: string,
  client: Client,
): Promise<IssuedSession> => {
  const outcome = await withActor(db, systemActor(client), async (ctx) => {
    const row = await ctx.trx
      .selectFrom('refreshTokens')
      .innerJoin('users', 'users.id', 'refreshTokens.userId')
      .select([
        'refreshTokens.id',
        'refreshTokens.familyId',
        'refreshTokens.expiresAt',
        'refreshTokens.replacedAt',
        'refreshTokens.revokedAt',
        'users.id as userId',
        'users.kind',
        'users.status',
        'users.permissionsVersion',
      ])
      .where('refreshTokens.tokenHash', '=', sha256(token))
      .forUpdate()
      .executeTakeFirst();
    if (!row || row.revokedAt || row.expiresAt <= new Date()) return { ok: false } as const;
    if (row.replacedAt) {
      await ctx.trx
        .updateTable('refreshTokens')
        .set({ revokedAt: new Date() })
        .where('familyId', '=', row.familyId)
        .where('revokedAt', 'is', null)
        .execute();
      await audit(ctx, {
        action: 'refresh_reuse',
        entity: 'users',
        entityId: row.userId,
        actorId: row.userId,
      });
      return { ok: false } as const;
    }
    if (row.status !== 'active') return { ok: false } as const;
    await ctx.trx
      .updateTable('refreshTokens')
      .set({ replacedAt: new Date() })
      .where('id', '=', row.id)
      .execute();
    const session = await issueSession(
      ctx,
      settings,
      { id: row.userId, kind: row.kind, permissionsVersion: row.permissionsVersion },
      client,
      row.familyId,
    );
    return { ok: true, session } as const;
  });
  if (!outcome.ok) throw new AppError('INVALID_REFRESH', 401, 'انتهت الجلسة، سجّل الدخول مجدداً');
  return outcome.session;
};

export const logout = async (db: Db, token: string, client: Client): Promise<void> => {
  await withActor(db, systemActor(client), async (ctx) => {
    const row = await ctx.trx
      .selectFrom('refreshTokens')
      .select(['familyId', 'userId'])
      .where('tokenHash', '=', sha256(token))
      .executeTakeFirst();
    if (!row) return;
    await ctx.trx
      .updateTable('refreshTokens')
      .set({ revokedAt: new Date() })
      .where('familyId', '=', row.familyId)
      .where('revokedAt', 'is', null)
      .execute();
    await audit(ctx, {
      action: 'logout',
      entity: 'users',
      entityId: row.userId,
      actorId: row.userId,
    });
  });
};

export const getMe = (db: Db, actor: Actor & { userId: string }): Promise<Me> =>
  withActor(db, actor, (ctx) => loadMe(ctx, actor.userId));

/** تغيير كلمة المرور: يبطل كل الجلسات الأخرى ويُصدر جلسة جديدة */
export const changePassword = async (
  db: Db,
  settings: AuthSettings,
  actor: Actor & { userId: string },
  input: ChangePasswordInput,
  client: Client,
): Promise<IssuedSession> => {
  return withActor(db, actor, async (ctx) => {
    const user = await ctx.trx
      .selectFrom('users')
      .select(['id', 'kind', 'email', 'passwordHash', 'permissionsVersion'])
      .where('id', '=', actor.userId)
      .executeTakeFirstOrThrow();
    if (!(await verifyPassword(user.passwordHash, input.currentPassword))) {
      throw new AppError('INVALID_CREDENTIALS', 400, 'كلمة المرور الحالية غير صحيحة');
    }
    if (input.currentPassword === input.newPassword) {
      throw passwordPolicyError('same_as_current');
    }
    const problem = checkPasswordPolicy(input.newPassword, user.email);
    if (problem) throw passwordPolicyError(problem);
    await ctx.trx
      .updateTable('users')
      .set({
        passwordHash: await hashPassword(input.newPassword),
        mustChangePassword: false,
        updatedAt: sql`now()`,
      })
      .where('id', '=', user.id)
      .execute();
    await ctx.trx
      .updateTable('refreshTokens')
      .set({ revokedAt: new Date() })
      .where('userId', '=', user.id)
      .where('revokedAt', 'is', null)
      .execute();
    await audit(ctx, { action: 'password_changed', entity: 'users', entityId: user.id });
    await enqueueNotification(ctx, user.id, 'password_changed');
    invalidateAuthCache(user.id);
    return issueSession(ctx, settings, user, client);
  });
};
