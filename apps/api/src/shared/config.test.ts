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
