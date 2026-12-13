import type { Permission } from '@afaq/shared';

export type Snapshot = {
  active: boolean;
  mustChangePassword: boolean;
  /** مدير نظام بلا TOTP والسياسة تشترطه */
  mfaSetupRequired: boolean;
  permissions: Permission[];
  permissionsVersion: number;
  at: number;
};

// ذاكرة مؤقتة 30ث لكل مستخدم؛ تُمسح فوراً عند تعديل المستخدم أو أدواره
export const CACHE_MS = 30_000;
export const cache = new Map<string, Snapshot>();
export const invalidateAuthCache = (userId?: string): void => {
  if (userId) cache.delete(userId);
  else cache.clear();
};

/**
 * سياسة التحقق الثنائي على مستوى العملية: تُضبط مرة من createApp (REQUIRE_ADMIN_TOTP).
 * Process-wide MFA policy, set once by createApp.
 */
export const authPolicy = { requireAdminTotp: false };
export const setAuthPolicy = (p: { requireAdminTotp: boolean }): void => {
  authPolicy.requireAdminTotp = p.requireAdminTotp;
  cache.clear();
};
