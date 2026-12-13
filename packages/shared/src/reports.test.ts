import { describe, expect, it } from 'vitest';
import { percent, reportQuerySchema, shiftDays } from './reports';

describe('فترة التقارير', () => {
  it('الافتراضي آخر 90 يوماً حتى اليوم بتوقيت UTC', () => {
    const q = reportQuerySchema.parse({});
    const today = new Date().toISOString().slice(0, 10);
    expect(q.to).toBe(today);
    expect(q.from).toBe(shiftDays(today, -89));
    expect(q.tz).toBe('UTC');
  });

  it('يحسب البداية من النهاية إن غابت', () => {
    expect(reportQuerySchema.parse({ to: '2026-03-31' }).from).toBe('2026-01-01');
  });

  it('يقبل فترة ومنطقة صالحتين', () => {
    expect(
      reportQuerySchema.parse({ from: '2026-01-01', to: '2026-12-31', tz: 'Asia/Riyadh' }),
    ).toEqual({ from: '2026-01-01', to: '2026-12-31', tz: 'Asia/Riyadh' });
  });

  it('يرفض التواريخ والمناطق والفترات غير الصالحة', () => {
    for (const bad of [
      { from: '2026-02-30', to: '2026-03-01' },
      { from: '2026-03-02', to: '2026-03-01' },
      { from: '2020-01-01', to: '2026-01-01' },
      { from: '2026-01-01', to: '2026-01-02', tz: 'Mars/Base' },
      { from: "2026-01-01'; drop", to: '2026-01-02' },
    ]) {
      expect(reportQuerySchema.safeParse(bad).success).toBe(false);
    }
  });

  it('النسبة المئوية', () => {
    expect(percent(1, 3)).toBe(33.3);
    expect(percent(0, 0)).toBeNull();
  });
});
