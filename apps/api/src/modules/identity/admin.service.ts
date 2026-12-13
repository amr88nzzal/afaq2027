import { sql } from 'kysely';
import {
  PERMISSIONS,
  type AuditQuery,
  type AuditRef,
  type AuditRow,
  type CreateStaffInput,
  type Permission,
  type RoleInput,
  type RoleRow,
  type RoleUpdate,
  type UpdateUserInput,
  type UserKind,
  type UserRow,
} from '@afaq/shared';
import type { Ctx } from '../../db/context.js';
import { audit } from '../../db/context.js';
import { AppError } from '../../shared/errors.js';
import { invalidateAuthCache } from './auth-cache.js';
import type { AuthContext } from './middleware.js';
import { hashPassword } from './password.js';
import { generateTempPassword } from './tokens.js';

const notFound = () => new AppError('NOT_FOUND', 404, 'العنصر غير موجود');

/** أي دور يُسند يجب أن تكون صلاحياته ضمن صلاحيات المُسنِد، فلا يرفع أحد صلاحياته بنفسه */
const assertCanGrant = async (ctx: Ctx, auth: AuthContext, roleIds: string[]): Promise<void> => {
  if (roleIds.length === 0) return;
  const roles = await ctx.trx
    .selectFrom('roles')
    .select(['id', 'key', 'isSystem'])
    .where('id', 'in', roleIds)
    .execute();
  if (roles.length !== new Set(roleIds).size) {
    throw new AppError('VALIDATION_ERROR', 400, 'دور غير موجود');
  }
  const mine = new Set(auth.permissions);
  const all = PERMISSIONS.every((p) => mine.has(p));
  for (const role of roles) {
    const perms =
      role.isSystem && role.key === 'admin'
        ? [...PERMISSIONS]
        : (
            await ctx.trx
              .selectFrom('rolePermissions')
              .select('permission')
              .where('roleId', '=', role.id)
              .execute()
          ).map((r) => r.permission);
    if (!all && perms.some((p) => !mine.has(p as Permission))) {
      throw new AppError('FORBIDDEN', 403, 'لا يمكنك إسناد دور بصلاحيات لا تملكها', {
        role: role.key,
      });
    }
  }
};

const isAdmin = async (ctx: Ctx, userId: string): Promise<boolean> =>
  !!(await ctx.trx
    .selectFrom('userRoles')
    .innerJoin('roles', 'roles.id', 'userRoles.roleId')
    .select('roles.id')
    .where('userRoles.userId', '=', userId)
    .where('roles.key', '=', 'admin')
    .where('roles.isSystem', '=', true)
    .executeTakeFirst());

const activeAdminCount = async (ctx: Ctx): Promise<number> => {
  const row = await ctx.trx
    .selectFrom('userRoles')
    .innerJoin('roles', 'roles.id', 'userRoles.roleId')
    .innerJoin('users', 'users.id', 'userRoles.userId')
    .select((eb) => eb.fn.countAll<string>().as('n'))
    .where('roles.key', '=', 'admin')
    .where('roles.isSystem', '=', true)
    .where('users.status', '=', 'active')
    .executeTakeFirstOrThrow();
  return Number(row.n);
};

const bumpVersion = async (ctx: Ctx, userIds: string[]): Promise<void> => {
  if (userIds.length === 0) return;
  await ctx.trx
    .updateTable('users')
    .set({ permissionsVersion: sql`permissions_version + 1` })
    .where('id', 'in', userIds)
    .execute();
  for (const id of userIds) invalidateAuthCache(id);
};

const toUserRow = (u: {
  id: string;
  kind: UserKind;
  email: string;
  fullName: string;
  status: 'active' | 'disabled';
  lastLoginAt: Date | null;
  createdAt: Date;
  roleIds: string[] | null;
}): UserRow => ({
  ...u,
  lastLoginAt: u.lastLoginAt?.toISOString() ?? null,
  createdAt: u.createdAt.toISOString(),
  roleIds: u.roleIds ?? [],
});

export const listUsers = async (
  ctx: Ctx,
  q: { kind?: UserKind; search?: string; page: number; pageSize: number },
): Promise<{ rows: UserRow[]; total: number }> => {
  let base = ctx.trx.selectFrom('users');
  if (q.kind) base = base.where('kind', '=', q.kind);
  if (q.search) {
    const term = `%${q.search.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    base = base.where((eb) => eb.or([eb('email', 'ilike', term), eb('fullName', 'ilike', term)]));
  }
  const total = await base
    .select((eb) => eb.fn.countAll<string>().as('n'))
    .executeTakeFirstOrThrow();
  const rows = await base
    .select([
      'users.id',
      'users.kind',
      'users.email',
      'users.fullName',
      'users.status',
      'users.lastLoginAt',
      'users.createdAt',
      sql<
        string[] | null
      >`(select array_agg(role_id::text) from user_roles ur where ur.user_id = users.id)`.as(
        'roleIds',
      ),
    ])
    .orderBy('users.createdAt', 'desc')
    .limit(q.pageSize)
    .offset((q.page - 1) * q.pageSize)
    .execute();
  return { rows: rows.map(toUserRow), total: Number(total.n) };
};

/** إنشاء موظف بكلمة مرور مؤقتة تُعرض مرة واحدة ويُجبر على تغييرها */
export const createStaff = async (
  ctx: Ctx,
  auth: AuthContext,
  input: CreateStaffInput,
): Promise<{ user: UserRow; tempPassword: string }> => {
  await assertCanGrant(ctx, auth, input.roleIds);
  const tempPassword = generateTempPassword();
  const created = await ctx.trx
    .insertInto('users')
    .values({
      kind: 'staff',
      email: input.email,
      fullName: input.fullName,
      phone: null,
      passwordHash: await hashPassword(tempPassword),
      mustChangePassword: true,
    })
    .onConflict((oc) => oc.column('email').doNothing())
    .returningAll()
    .executeTakeFirst();
  if (!created) throw new AppError('EMAIL_TAKEN', 409, 'هذا البريد مسجّل مسبقاً');
  if (input.roleIds.length) {
    await ctx.trx
      .insertInto('userRoles')
      .values([...new Set(input.roleIds)].map((roleId) => ({ userId: created.id, roleId })))
      .execute();
  }
  return {
    user: toUserRow({ ...created, createdAt: created.createdAt, roleIds: input.roleIds }),
    tempPassword,
  };
};

export const updateUser = async (
  ctx: Ctx,
  auth: AuthContext,
  id: string,
  input: UpdateUserInput,
): Promise<void> => {
  const user = await ctx.trx
    .selectFrom('users')
    .select(['id', 'status'])
    .where('id', '=', id)
    // الموظفون فقط: الطالب يُفعَّل ويُعطَّل من شاشة الطلاب (students.manage)
    .where('kind', '=', 'staff')
    .forUpdate()
    .executeTakeFirst();
  if (!user) throw notFound();
  const targetIsAdmin = await isAdmin(ctx, id);
  // تعديل مدير نظام يحتاج مدير نظام
  if (targetIsAdmin && !(await isAdmin(ctx, auth.userId))) {
    throw new AppError('FORBIDDEN', 403, 'تعديل مدير النظام يتطلب مدير نظام');
  }
  if (input.status === 'disabled' && id === auth.userId) {
    throw new AppError('CANNOT_DISABLE_SELF', 409, 'لا يمكنك تعطيل حسابك');
  }

  if (input.fullName !== undefined || input.status !== undefined) {
    await ctx.trx
      .updateTable('users')
      .set({
        ...(input.fullName !== undefined ? { fullName: input.fullName } : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
        updatedAt: sql`now()`,
      })
      .where('id', '=', id)
      .execute();
    if (input.status === 'disabled') {
      await ctx.trx
        .updateTable('refreshTokens')
        .set({ revokedAt: new Date() })
        .where('userId', '=', id)
        .where('revokedAt', 'is', null)
        .execute();
    }
  }

  if (input.roleIds) {
    const next = [...new Set(input.roleIds)];
    const current = (
      await ctx.trx.selectFrom('userRoles').select('roleId').where('userId', '=', id).execute()
    ).map((r) => r.roleId);
    const added = next.filter((r) => !current.includes(r));
    const removed = current.filter((r) => !next.includes(r));
    await assertCanGrant(ctx, auth, added);
    if (removed.length) {
      await ctx.trx
        .deleteFrom('userRoles')
        .where('userId', '=', id)
        .where('roleId', 'in', removed)
        .execute();
    }
    if (added.length) {
      await ctx.trx
        .insertInto('userRoles')
        .values(added.map((roleId) => ({ userId: id, roleId })))
        .execute();
    }
  }

  // لا يبقى النظام بلا مدير نشط
  if (targetIsAdmin && (await activeAdminCount(ctx)) === 0) {
    throw new AppError('LAST_ADMIN', 409, 'يجب أن يبقى مدير نظام نشط واحد على الأقل');
  }
  await bumpVersion(ctx, [id]);
};

export const resetPassword = async (
  ctx: Ctx,
  auth: AuthContext,
  id: string,
): Promise<{ tempPassword: string }> => {
  const user = await ctx.trx
    .selectFrom('users')
    .select(['id'])
    .where('id', '=', id)
    // كلمة المرور المؤقتة للموظفين فقط؛ الطالب يستعيد كلمة مروره بالبريد
    .where('kind', '=', 'staff')
    .executeTakeFirst();
  if (!user) throw notFound();
  if ((await isAdmin(ctx, id)) && !(await isAdmin(ctx, auth.userId))) {
    throw new AppError('FORBIDDEN', 403, 'تعديل مدير النظام يتطلب مدير نظام');
  }
  const tempPassword = generateTempPassword();
  await ctx.trx
    .updateTable('users')
    .set({
      passwordHash: await hashPassword(tempPassword),
      mustChangePassword: true,
      failedLogins: 0,
      lockedUntil: null,
      updatedAt: sql`now()`,
    })
    .where('id', '=', id)
    .execute();
  await ctx.trx
    .updateTable('refreshTokens')
    .set({ revokedAt: new Date() })
    .where('userId', '=', id)
    .where('revokedAt', 'is', null)
    .execute();
  await audit(ctx, { action: 'password_reset', entity: 'users', entityId: id });
  invalidateAuthCache(id);
  return { tempPassword };
};

export const listRoles = async (ctx: Ctx): Promise<RoleRow[]> => {
  const roles = await ctx.trx
    .selectFrom('roles')
    .select([
      'roles.id',
      'roles.key',
      'roles.nameAr',
      'roles.nameEn',
      'roles.isSystem',
      sql<
        string[] | null
      >`(select array_agg(permission order by permission) from role_permissions rp where rp.role_id = roles.id)`.as(
        'permissions',
      ),
      sql<string>`(select count(*) from user_roles ur where ur.role_id = roles.id)`.as('userCount'),
    ])
    .orderBy('roles.isSystem', 'desc')
    .orderBy('roles.createdAt')
    .execute();
  return roles.map((r) => ({
    ...r,
    permissions:
      r.isSystem && r.key === 'admin' ? [...PERMISSIONS] : ((r.permissions ?? []) as Permission[]),
    userCount: Number(r.userCount),
  }));
};

const usersOfRole = async (ctx: Ctx, roleId: string): Promise<string[]> =>
  (
    await ctx.trx.selectFrom('userRoles').select('userId').where('roleId', '=', roleId).execute()
  ).map((r) => r.userId);

const assertPermsWithin = (auth: AuthContext, perms: readonly string[]) => {
  const mine = new Set<string>(auth.permissions);
  const missing = perms.filter((p) => !mine.has(p));
  if (missing.length) {
    throw new AppError('FORBIDDEN', 403, 'لا يمكنك منح صلاحيات لا تملكها', { missing });
  }
};

export const createRole = async (
  ctx: Ctx,
  auth: AuthContext,
  input: RoleInput,
): Promise<string> => {
  assertPermsWithin(auth, input.permissions);
  const role = await ctx.trx
    .insertInto('roles')
    .values({ key: input.key, nameAr: input.nameAr, nameEn: input.nameEn })
    .onConflict((oc) => oc.column('key').doNothing())
    .returning('id')
    .executeTakeFirst();
  if (!role) throw new AppError('ROLE_KEY_TAKEN', 409, 'مفتاح الدور مستخدم');
  const perms = [...new Set(input.permissions)];
  if (perms.length) {
    await ctx.trx
      .insertInto('rolePermissions')
      .values(perms.map((permission) => ({ roleId: role.id, permission })))
      .execute();
  }
  return role.id;
};

export const updateRole = async (
  ctx: Ctx,
  auth: AuthContext,
  id: string,
  input: RoleUpdate,
): Promise<void> => {
  const role = await ctx.trx
    .selectFrom('roles')
    .select(['id', 'isSystem'])
    .where('id', '=', id)
    .forUpdate()
    .executeTakeFirst();
  if (!role) throw notFound();
  if (role.isSystem) throw new AppError('SYSTEM_ROLE', 409, 'دور النظام لا يُعدَّل');
  if (input.nameAr !== undefined || input.nameEn !== undefined) {
    await ctx.trx
      .updateTable('roles')
      .set({
        ...(input.nameAr !== undefined ? { nameAr: input.nameAr } : {}),
        ...(input.nameEn !== undefined ? { nameEn: input.nameEn } : {}),
        updatedAt: sql`now()`,
      })
      .where('id', '=', id)
      .execute();
  }
  if (input.permissions) {
    const next = [...new Set(input.permissions)];
    const current = (
      await ctx.trx
        .selectFrom('rolePermissions')
        .select('permission')
        .where('roleId', '=', id)
        .execute()
    ).map((r) => r.permission);
    const added = next.filter((p) => !current.includes(p));
    const removed = current.filter((p) => !(next as string[]).includes(p));
    assertPermsWithin(auth, [...added, ...removed]);
    if (removed.length) {
      await ctx.trx
        .deleteFrom('rolePermissions')
        .where('roleId', '=', id)
        .where('permission', 'in', removed)
        .execute();
    }
    if (added.length) {
      await ctx.trx
        .insertInto('rolePermissions')
        .values(added.map((permission) => ({ roleId: id, permission })))
        .execute();
    }
    await bumpVersion(ctx, await usersOfRole(ctx, id));
  }
};

export const deleteRole = async (ctx: Ctx, id: string): Promise<void> => {
  const role = await ctx.trx
    .selectFrom('roles')
    .select(['id', 'isSystem'])
    .where('id', '=', id)
    .forUpdate()
    .executeTakeFirst();
  if (!role) throw notFound();
  if (role.isSystem) throw new AppError('SYSTEM_ROLE', 409, 'دور النظام لا يُحذف');
  if ((await usersOfRole(ctx, id)).length) {
    throw new AppError('ROLE_IN_USE', 409, 'الدور مسند لمستخدمين؛ أزله منهم أولاً');
  }
  await ctx.trx.deleteFrom('roles').where('id', '=', id).execute();
};

export const listAudit = async (
  ctx: Ctx,
  q: AuditQuery,
): Promise<{ rows: AuditRow[]; total: number }> => {
  let base = ctx.trx.selectFrom('auditLogs').leftJoin('users', 'users.id', 'auditLogs.actorId');
  if (q.entity) base = base.where('auditLogs.entity', '=', q.entity);
  if (q.action) base = base.where('auditLogs.action', '=', q.action);
  if (q.actorId) base = base.where('auditLogs.actorId', '=', q.actorId);
  const total = await base
    .select((eb) => eb.fn.countAll<string>().as('n'))
    .executeTakeFirstOrThrow();
  const rows = await base
    .select([
      'auditLogs.id',
      'auditLogs.at',
      'auditLogs.actorId',
      'users.fullName as actorName',
      'auditLogs.actorKind',
      'auditLogs.action',
      'auditLogs.entity',
      'auditLogs.entityId',
      'auditLogs.before',
      'auditLogs.after',
      'auditLogs.ip',
    ])
    .orderBy('auditLogs.id', 'desc')
    .limit(q.pageSize)
    .offset((q.page - 1) * q.pageSize)
    .execute();
  const refs = await resolveAuditRefs(ctx, rows);
  return {
    rows: rows.map((r) => {
      const ids = new Set(refIdsOf(r).map(([, id]) => id));
      return {
        ...r,
        id: String(r.id),
        at: r.at.toISOString(),
        refs: Object.fromEntries([...refs].filter(([id]) => ids.has(id))),
      };
    }),
    total: Number(total.n),
  };
};

/** الحقول التي تحمل معرّفاً لجدول آخر، ونوع ذلك الجدول */
type RefKind = 'user' | 'role' | 'program' | 'university' | 'application' | 'inquiry' | 'media';
const REF_FIELDS: Record<string, RefKind> = {
  userId: 'user',
  studentId: 'user',
  counselorId: 'user',
  assignedTo: 'user',
  uploadedBy: 'user',
  updatedBy: 'user',
  createdBy: 'user',
  roleId: 'role',
  programId: 'program',
  universityId: 'university',
  applicationId: 'application',
  inquiryId: 'inquiry',
  mediaId: 'media',
  coverMediaId: 'media',
  logoMediaId: 'media',
};
/** كيانات معرّفها هو معرّف مستخدم */
const USER_ENTITIES = new Set(['users', 'student_profiles', 'student_data']);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const refIdsOf = (r: {
  entity: string;
  entityId: string | null;
  before: unknown;
  after: unknown;
}): [RefKind, string][] => {
  const out: [RefKind, string][] = [];
  if (r.entityId && USER_ENTITIES.has(r.entity) && UUID.test(r.entityId)) {
    out.push(['user', r.entityId]);
  }
  for (const side of [r.before, r.after]) {
    if (!side || typeof side !== 'object') continue;
    for (const [k, v] of Object.entries(side as Record<string, unknown>)) {
      const kind = REF_FIELDS[k];
      if (kind && typeof v === 'string' && UUID.test(v)) out.push([kind, v]);
    }
  }
  return out;
};

/**
 * أسماء مقروءة للمعرّفات في صفحة واحدة من السجل، بدفعة استعلام لكل نوع.
 * تجري تحت سياسات RLS للفاعل: ما لا يراه يبقى بلا اسم وتعرض الواجهة بديلاً عاماً.
 */
const resolveAuditRefs = async (
  ctx: Ctx,
  rows: { entity: string; entityId: string | null; before: unknown; after: unknown }[],
): Promise<Map<string, AuditRef>> => {
  const wanted = new Map<RefKind, Set<string>>();
  for (const r of rows) {
    for (const [kind, id] of refIdsOf(r)) {
      if (!wanted.has(kind)) wanted.set(kind, new Set());
      wanted.get(kind)!.add(id);
    }
  }
  const ids = (k: RefKind) => [...(wanted.get(k) ?? [])];
  const refs = new Map<string, AuditRef>();
  const both = (id: string, ar: string, en: string = ar) => refs.set(id, { ar, en });
  if (ids('user').length) {
    const users = await ctx.trx
      .selectFrom('users')
      .select(['id', 'fullName'])
      .where('id', 'in', ids('user'))
      .execute();
    for (const u of users) both(u.id, u.fullName);
  }
  if (ids('role').length) {
    const roles = await ctx.trx
      .selectFrom('roles')
      .select(['id', 'nameAr', 'nameEn'])
      .where('id', 'in', ids('role'))
      .execute();
    for (const r of roles) both(r.id, r.nameAr, r.nameEn);
  }
  if (ids('program').length) {
    const programs = await ctx.trx
      .selectFrom('programs')
      .select(['id', 'nameAr', 'nameEn'])
      .where('id', 'in', ids('program'))
      .execute();
    for (const p of programs) both(p.id, p.nameAr, p.nameEn);
  }
  if (ids('university').length) {
    const unis = await ctx.trx
      .selectFrom('universities')
      .select(['id', 'nameAr', 'nameEn'])
      .where('id', 'in', ids('university'))
      .execute();
    for (const u of unis) both(u.id, u.nameAr, u.nameEn);
  }
  if (ids('application').length) {
    const apps = await ctx.trx
      .selectFrom('applications')
      .select(['id', 'reference'])
      .where('id', 'in', ids('application'))
      .execute();
    for (const a of apps) both(a.id, a.reference);
  }
  if (ids('inquiry').length) {
    const inqs = await ctx.trx
      .selectFrom('inquiries')
      .select(['id', 'reference'])
      .where('id', 'in', ids('inquiry'))
      .execute();
    for (const i of inqs) both(i.id, i.reference);
  }
  if (ids('media').length) {
    const media = await ctx.trx
      .selectFrom('media')
      .select(['id', 'fileName'])
      .where('id', 'in', ids('media'))
      .execute();
    for (const m of media) both(m.id, m.fileName);
  }
  return refs;
};
