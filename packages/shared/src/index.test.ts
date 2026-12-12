import { describe, expect, it } from 'vitest';
import { healthSchema } from './index';

describe('healthSchema', () => {
  it('يقبل حالة صحيحة ويرفض قيمة غير معروفة', () => {
    expect(healthSchema.parse({ status: 'ok', checks: { db: 'up' } }).status).toBe('ok');
    expect(() => healthSchema.parse({ status: 'bad', checks: {} })).toThrow();
  });
});
