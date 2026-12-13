import { describe, expect, it } from 'vitest';
import { loadConfig } from './config.js';

describe('loadConfig', () => {
  it('يعطي القيم الافتراضية ويعامل النص الفارغ كغياب', () => {
    const c = loadConfig({ DATABASE_URL: '' });
    expect(c.PORT).toBe(3000);
    expect(c.DATABASE_URL).toBeUndefined();
  });

  it('يرفض مستوى سجل غير معروف', () => {
    expect(() => loadConfig({ LOG_LEVEL: 'loud' })).toThrow();
  });
});

describe('loadConfig: المصادقة', () => {
  it('يشترط JWT_SECRET حين توجد قاعدة', () => {
    expect(() => loadConfig({ DATABASE_URL: 'postgresql://a:b@h/d' })).toThrow(/JWT_SECRET/);
    const c = loadConfig({ DATABASE_URL: 'postgresql://a:b@h/d', JWT_SECRET: 'x'.repeat(32) });
    expect(c.ACCESS_TTL_SECONDS).toBe(900);
    expect(c.COOKIE_SECURE).toBe(true);
  });

  it('يقرأ COOKIE_SECURE=false', () => {
    expect(loadConfig({ COOKIE_SECURE: 'false' }).COOKIE_SECURE).toBe(false);
  });
});

describe('loadConfig: المستندات', () => {
  it('يشترط مفتاح التشفير مع مجلد الرفع ويتحقق من طوله', () => {
    expect(() => loadConfig({ UPLOAD_DIR: '/data/uploads' })).toThrow(/FILES_ENCRYPTION_KEYS/);
    expect(() => loadConfig({ UPLOAD_DIR: '/x', FILES_ENCRYPTION_KEYS: 'k1:abc' })).toThrow(/32/);
    const key = `k1:${Buffer.alloc(32, 1).toString('base64')}`;
    expect(loadConfig({ UPLOAD_DIR: '/x', FILES_ENCRYPTION_KEYS: key }).UPLOAD_DIR).toBe('/x');
  });
});
