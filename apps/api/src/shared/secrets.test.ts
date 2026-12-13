import { describe, expect, it } from 'vitest';
import { createSecretBox } from './secrets.js';

const k = (n: number) => Buffer.alloc(32, n).toString('base64');

describe('SecretBox', () => {
  it('يشفّر ويفك، ويرفض سياقاً آخر، ويقرأ بمفتاح قديم بعد التدوير', () => {
    const old = createSecretBox(`k1:${k(1)}`);
    const sealed = old.seal('JBSWY3DP', 'totp:u1');
    expect(sealed.startsWith('k1:')).toBe(true);
    expect(sealed).not.toContain('JBSWY3DP');
    expect(old.open(sealed, 'totp:u1')).toBe('JBSWY3DP');
    expect(() => old.open(sealed, 'totp:u2')).toThrow();
    const rotated = createSecretBox(`k2:${k(2)},k1:${k(1)}`);
    expect(rotated.open(sealed, 'totp:u1')).toBe('JBSWY3DP');
    expect(rotated.seal('x', 'c').startsWith('k2:')).toBe(true);
  });
});
