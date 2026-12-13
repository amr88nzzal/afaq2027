import { z } from 'zod';

/** كتالوج الصلاحيات: المصدر الوحيد للرموز؛ الخادم يزامنه ويفحصه، والواجهة تعرضه */
export const PERMISSIONS = [
  'users.read',
  'users.manage',
  'roles.manage',
  'audit.read',
  'students.read',
  'students.manage',
  'applications.read',
  'applications.manage',
  'universities.read',
  'universities.manage',
  'content.manage',
  'inquiries.read',
  'inquiries.manage',
  'meetings.manage',
  'settings.manage',
  'reports.read',
  // مسح البيانات الشخصية لطالب نهائياً (مدير النظام افتراضياً)
  'students.erase',
] as const;
export type Permission = (typeof PERMISSIONS)[number];

/** صلاحيات الأدوار المبدئية غير الإدارية (مدير النظام يملك الكل دائماً) */
export const DEFAULT_ROLE_PERMISSIONS: Record<string, Permission[]> = {
  counselor: [
    'students.read',
    'students.manage',
    'applications.read',
    'applications.manage',
    'universities.read',
    'inquiries.read',
    'inquiries.manage',
    'meetings.manage',
  ],
  editor: ['content.manage', 'universities.read', 'universities.manage'],
  viewer: ['students.read', 'applications.read', 'universities.read', 'inquiries.read'],
};

export const USER_KINDS = ['staff', 'student'] as const;
export type UserKind = (typeof USER_KINDS)[number];

export const MIN_PASSWORD_LENGTH = 10;

const email = z.string().trim().toLowerCase().email().max(254);
const password = z.string().min(1).max(200);
const newPassword = z.string().min(MIN_PASSWORD_LENGTH).max(200);
const fullName = z.string().trim().min(2).max(200);

export const loginSchema = z.object({ email, password });
export type LoginInput = z.infer<typeof loginSchema>;

export const registerStudentSchema = z.object({
  fullName,
  email,
  password: newPassword,
  phone: z.string().trim().max(30).optional(),
  /** موافقة صريحة على سياسة الخصوصية (إلزامية) */
  acceptPrivacy: z.literal(true),
  locale: z.enum(['ar', 'en']).default('ar'),
});
export type RegisterStudentInput = z.infer<typeof registerStudentSchema>;

export const changePasswordSchema = z.object({
  currentPassword: password,
  newPassword,
});
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

export const createStaffSchema = z.object({
  fullName,
  email,
  roleIds: z.array(z.string().uuid()).max(20).default([]),
});
export type CreateStaffInput = z.infer<typeof createStaffSchema>;

export const updateUserSchema = z.object({
  fullName: fullName.optional(),
  status: z.enum(['active', 'disabled']).optional(),
  roleIds: z.array(z.string().uuid()).max(20).optional(),
});
export type UpdateUserInput = z.infer<typeof updateUserSchema>;

export const roleInputSchema = z.object({
  key: z.string().regex(/^[a-z][a-z0-9_]{1,49}$/),
  nameAr: z.string().trim().min(1).max(100),
  nameEn: z.string().trim().min(1).max(100),
  permissions: z.array(z.enum(PERMISSIONS)).max(PERMISSIONS.length),
});
export type RoleInput = z.infer<typeof roleInputSchema>;
export const roleUpdateSchema = roleInputSchema.omit({ key: true }).partial();
export type RoleUpdate = z.infer<typeof roleUpdateSchema>;

export const auditQuerySchema = z.object({
  entity: z.string().max(50).optional(),
  actorId: z.string().uuid().optional(),
  action: z.string().max(50).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
});
export type AuditQuery = z.infer<typeof auditQuerySchema>;

/** المستخدم كما يعرضه /auth/me */
export type Me = {
  id: string;
  kind: UserKind;
  email: string;
  fullName: string;
  mustChangePassword: boolean;
  permissions: Permission[];
  locale: 'ar' | 'en';
  emailVerified: boolean;
  /** للموظف: التحقق الثنائي مفعّل */
  totpEnabled: boolean;
  /** مدير نظام بلا تحقق ثنائي: لا يعمل إلا إعداده */
  mfaSetupRequired: boolean;
};

export type Session = { accessToken: string; expiresIn: number; user: Me };

export type UserRow = {
  id: string;
  kind: UserKind;
  email: string;
  fullName: string;
  status: 'active' | 'disabled';
  lastLoginAt: string | null;
  createdAt: string;
  roleIds: string[];
};

export type RoleRow = {
  id: string;
  key: string;
  nameAr: string;
  nameEn: string;
  isSystem: boolean;
  permissions: Permission[];
  userCount: number;
};

export type AuditRow = {
  id: string;
  at: string;
  actorId: string | null;
  actorName: string | null;
  actorKind: string | null;
  action: string;
  entity: string;
  entityId: string | null;
  before: unknown;
  after: unknown;
  ip: string | null;
  /** أسماء مقروءة للمعرّفات المذكورة في الحدث (مستخدم، دور، تخصص...) */
  refs: Record<string, AuditRef>;
};

/** اسم معرّف في سجل التدقيق بلغتين (يتساويان إن لم يكن للاسم ترجمة) */
export type AuditRef = { ar: string; en: string };
