import { describe, expect, it, vi } from 'vitest';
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
  it('تيليجرام: التوكن والاسم معاً، والإنتاج يشترط PUBLIC_URL', () => {
    expect(() => loadConfig({ TELEGRAM_BOT_TOKEN: '123:' + 'a'.repeat(35) })).toThrow(
      /go together/,
    );
    const c = loadConfig({
      TELEGRAM_BOT_TOKEN: '123:' + 'a'.repeat(35),
      TELEGRAM_BOT_USERNAME: '@afaq_bot',
    });
    expect(c.TELEGRAM_BOT_USERNAME).toBe('afaq_bot');
    expect(c.REQUIRE_ADMIN_TOTP).toBe(false);
    expect(loadConfig({ REQUIRE_ADMIN_TOTP: 'true' }).REQUIRE_ADMIN_TOTP).toBe(true);
    const prod = {
      NODE_ENV: 'production',
      DATABASE_URL: 'postgres://a@b/c',
      JWT_SECRET: 'x'.repeat(40),
    };
    expect(() => loadConfig(prod)).toThrow(/PUBLIC_URL/);
    expect(() =>
      loadConfig({
        ...prod,
        PUBLIC_URL: 'https://a.test',
        SMTP_URL: 'smtps://u:p@smtp.gmail.com:465',
      }),
    ).toThrow(/MAIL_FROM/);
  });
});

describe('loadConfig: التنبيه التشغيلي', () => {
  const bot = { TELEGRAM_BOT_TOKEN: `123:${'a'.repeat(35)}`, TELEGRAM_BOT_USERNAME: 'afaq_bot' };
  it('يقبل رقم محادثة (والمجموعة بإشارة سالبة) مع توكن البوت', () => {
    expect(
      loadConfig({ ...bot, ALERT_TELEGRAM_CHAT_ID: '-1001234567' }).ALERT_TELEGRAM_CHAT_ID,
    ).toBe('-1001234567');
    expect(loadConfig({}).ALERT_INTERVAL_MINUTES).toBe(5);
  });
  it('يرفض اسم مستخدم بدل الرقم، والرقم بلا بوت', () => {
    expect(() => loadConfig({ ...bot, ALERT_TELEGRAM_CHAT_ID: '@amr' })).toThrow();
    expect(() => loadConfig({ ALERT_TELEGRAM_CHAT_ID: '12345' })).toThrow(/TELEGRAM_BOT_TOKEN/);
    expect(() => loadConfig({ ALERT_EMAIL: 'not-an-email' })).toThrow();
  });
});

describe('loadConfig: Umami', () => {
  it('العنوان الداخلي افتراضي، والمفتاح بصيغة umami_ فقط', () => {
    const c = loadConfig({ UMAMI_API_KEY: '' });
    expect(c.UMAMI_API_URL).toBe('http://umami:3000');
    expect(c.UMAMI_API_KEY).toBeUndefined();
    expect(loadConfig({ UMAMI_API_KEY: 'umami_abcDEF123456' }).UMAMI_API_KEY).toBe(
      'umami_abcDEF123456',
    );
    // قيمة خاطئة لا تُسقط الخادم: تُهمل ويُعطَّل قسم الزيارات
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(loadConfig({ UMAMI_API_KEY: 'admin:password' }).UMAMI_API_KEY).toBeUndefined();
    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();
  });
});
