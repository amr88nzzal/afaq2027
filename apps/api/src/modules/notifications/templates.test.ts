import { describe, expect, it } from 'vitest';
import { NOTIFICATION_TEMPLATES } from '@afaq/shared';
import { linkOf, render, toHtml, toText } from './templates.js';

const base = { name: 'سارة <b>', publicUrl: 'https://afaq.test/' };

describe('قوالب الإشعارات', () => {
  it('كل قالب له نسختان بلغتين', () => {
    for (const template of NOTIFICATION_TEMPLATES) {
      for (const locale of ['ar', 'en'] as const) {
        const r = render({
          ...base,
          template,
          locale,
          payload: {
            path: '/x',
            reference: 'AFQ-2027-00001',
            status: 'under_review',
            studentName: 'Omar',
          },
        });
        expect(r.subject.length).toBeGreaterThan(5);
        expect(r.text.length).toBeGreaterThan(20);
      }
    }
  });

  it('الرابط داخلي فقط: لا روابط خارجية ولا //', () => {
    expect(linkOf('https://afaq.test/', '/reset-password#token=abc')).toBe(
      'https://afaq.test/reset-password#token=abc',
    );
    expect(() => linkOf('https://afaq.test', 'https://evil.test')).toThrow();
    expect(() => linkOf('https://afaq.test', '//evil.test')).toThrow();
  });

  it('HTML يهرّب المدخلات ويضبط الاتجاه، والنص يحمل الرابط', () => {
    const r = render({
      ...base,
      template: 'application_status',
      locale: 'ar',
      payload: { path: '/portal', reference: 'R1', status: 'enrolled' },
    });
    expect(r.subject).toContain('مسجَّل');
    const html = toHtml(r, 'ar');
    expect(html).toContain('dir="rtl"');
    expect(html).toContain('سارة &lt;b&gt;');
    expect(html).not.toContain('<b>');
    expect(toText(r)).toContain('https://afaq.test/portal');
  });

  it('قالب مجهول يُرفض', () => {
    expect(() => render({ ...base, template: 'nope', locale: 'ar', payload: {} })).toThrow();
  });
});
