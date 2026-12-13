import { describe, expect, it } from 'vitest';
import {
  base32Decode,
  base32Encode,
  generateRecoveryCodes,
  generateTotpSecret,
  hotp,
  otpauthUrl,
  verifyTotp,
} from './totp.js';
import { RECOVERY_CODE } from '@afaq/shared';

// سر RFC 6238 للاختبار: "12345678901234567890"
const RFC_SECRET = base32Encode(Buffer.from('12345678901234567890'));

describe('TOTP', () => {
  it('base32 ذهاباً وإياباً', () => {
    const buf = Buffer.from('hello totp!');
    expect(base32Decode(base32Encode(buf)).equals(buf)).toBe(true);
    expect(RFC_SECRET).toBe('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
  });

  it('متجهات RFC 6238 (SHA1، آخر 6 أرقام)', () => {
    // T = 59s → 94287082 ، T = 1111111109 → 07081804 ، T = 1234567890 → 89005924
    expect(hotp(RFC_SECRET, Math.floor(59 / 30))).toBe('287082');
    expect(hotp(RFC_SECRET, Math.floor(1111111109 / 30))).toBe('081804');
    expect(hotp(RFC_SECRET, Math.floor(1234567890 / 30))).toBe('005924');
  });

  it('نافذة ±1 خطوة، ورفض الخطوة المستعملة وما قبلها', () => {
    const now = 1_700_000_000_000;
    const step = Math.floor(now / 30_000);
    expect(verifyTotp(RFC_SECRET, hotp(RFC_SECRET, step), null, now)).toBe(step);
    expect(verifyTotp(RFC_SECRET, hotp(RFC_SECRET, step - 1), null, now)).toBe(step - 1);
    expect(verifyTotp(RFC_SECRET, hotp(RFC_SECRET, step + 2), null, now)).toBeNull();
    expect(verifyTotp(RFC_SECRET, hotp(RFC_SECRET, step), step, now)).toBeNull();
    expect(verifyTotp(RFC_SECRET, 'abcdef', null, now)).toBeNull();
  });

  it('سر 160 بت، ورابط otpauth، ورموز استرداد بالصيغة المتوقعة', () => {
    expect(base32Decode(generateTotpSecret())).toHaveLength(20);
    const url = otpauthUrl('ABC', 'a@b.c', 'Afaq Global');
    expect(url).toBe(
      'otpauth://totp/Afaq%20Global%3Aa%40b.c?secret=ABC&issuer=Afaq+Global&algorithm=SHA1&digits=6&period=30',
    );
    const codes = generateRecoveryCodes();
    expect(new Set(codes).size).toBe(10);
    for (const c of codes) expect(c).toMatch(RECOVERY_CODE);
  });
});
