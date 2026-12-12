import { describe, expect, it } from 'vitest';
import {
  DEFAULT_ROLE_PERMISSIONS,
  PERMISSIONS,
  loginSchema,
  registerStudentSchema,
  roleInputSchema,
} from './index';

describe('identity schemas', () => {
  it('يوحّد البريد ويرفض الفارغ', () => {
    expect(loginSchema.parse({ email: ' A@B.com ', password: 'x' }).email).toBe('a@b.com');
    expect(() => loginSchema.parse({ email: 'nope', password: 'x' })).toThrow();
  });

  it('يشترط طول كلمة المرور عند التسجيل', () => {
    expect(() =>
      registerStudentSchema.parse({ fullName: 'طالب', email: 's@x.com', password: 'short' }),
    ).toThrow();
  });

  it('يرفض صلاحية خارج الكتالوج', () => {
    expect(() =>
      roleInputSchema.parse({ key: 'r1', nameAr: 'أ', nameEn: 'a', permissions: ['x.y'] }),
    ).toThrow();
  });

  it('صلاحيات الأدوار المبدئية من الكتالوج', () => {
    for (const perms of Object.values(DEFAULT_ROLE_PERMISSIONS)) {
      for (const p of perms) expect(PERMISSIONS).toContain(p);
    }
  });
});
