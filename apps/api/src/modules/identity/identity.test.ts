import { describe, expect, it } from 'vitest';
import { checkPasswordPolicy, hashPassword, verifyPassword } from './password.js';
import { generateTempPassword, signAccessToken, verifyAccessToken } from './tokens.js';

const SECRET = 's'.repeat(40);

describe('سياسة كلمة المرور', () => {
  it('ترفض القصيرة والشائعة وما يحتوي البريد', () => {
    expect(checkPasswordPolicy('short')).toBe('too_short');
    expect(checkPasswordPolicy('qwertyuiop')).toBe('common');
    expect(checkPasswordPolicy('aaaaaaaaaaaa')).toBe('common');
    expect(checkPasswordPolicy('xx-mohamed-2027', 'mohamed@x.com')).toBe('contains_email');
    expect(checkPasswordPolicy('Strong-Pass-2027!', 'sara@x.com')).toBeNull();
  });

  it('argon2id يتحقق من الصحيحة فقط', async () => {
    const h = await hashPassword('Strong-Pass-2027!');
    expect(h).toMatch(/^\$argon2id\$/);
    expect(await verifyPassword(h, 'Strong-Pass-2027!')).toBe(true);
    expect(await verifyPassword(h, 'wrong')).toBe(false);
    expect(await verifyPassword('not-a-hash', 'x')).toBe(false);
  });
});

describe('التوكنات', () => {
  it('توقيع وتحقق، ورفض السر الخاطئ والنوع المجهول', async () => {
    const t = await signAccessToken(
      { userId: 'u1', kind: 'staff', permissionsVersion: 3 },
      SECRET,
      60,
    );
    expect(await verifyAccessToken(t, SECRET)).toEqual({
      userId: 'u1',
      kind: 'staff',
      permissionsVersion: 3,
    });
    expect(await verifyAccessToken(t, 'o'.repeat(40))).toBeNull();
    expect(await verifyAccessToken('garbage', SECRET)).toBeNull();
  });

  it('كلمة مؤقتة بطول كافٍ وبلا أحرف ملتبسة', () => {
    const p = generateTempPassword();
    expect(p).toHaveLength(14);
    expect(p).not.toMatch(/[0O1lI]/);
  });
});
