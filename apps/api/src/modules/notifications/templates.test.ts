import { describe, expect, it } from 'vitest';
import { NOTIFICATION_TEMPLATES } from '@afaq/shared';
import { dueText, linkOf, render, toHtml, toText } from './templates.js';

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
            unsubscribeToken: 'abc.def',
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

describe('قوالب الاجتماعات', () => {
  const payload = {
    meetingId: '11111111-1111-4111-8111-111111111111',
    sequence: 2,
    startsAt: '2027-01-10T07:00:00.000Z',
    endsAt: '2027-01-10T07:30:00.000Z',
    url: 'https://meet.google.com/abc',
    topic: 'اختيار الجامعة; والمنح, أيضاً',
    timezone: 'Asia/Riyadh',
    otherName: 'المستشار',
    role: 'attendee',
  };

  it('الوقت بمنطقة المستلم، وملف ics بتوقيت UTC وتسلسل', () => {
    const r = render({ ...base, template: 'meeting_scheduled', locale: 'en', payload });
    expect(r.text).toContain('10 January 2027 at 10:00 (Asia/Riyadh)');
    expect(r.action?.url).toBe('https://meet.google.com/abc');
    const ics = r.attachment!.content;
    expect(ics).toContain('DTSTART:20270110T070000Z');
    expect(ics).toContain('SEQUENCE:2');
    // الأسطر الطويلة مطويّة: نفكّها قبل الفحص
    expect(ics.replace(/\r\n /g, '')).toContain(
      String.raw`DESCRIPTION:اختيار الجامعة\; والمنح\, أيضاً`,
    );
    expect(ics.split('\r\n').every((l) => Buffer.byteLength(l) <= 75)).toBe(true);
  });

  it('رابط غير https لا يُعرض، والتذكير بلا مرفق، والإلغاء يعرض السبب', () => {
    const insecure = render({
      ...base,
      template: 'meeting_reminder',
      locale: 'ar',
      payload: { ...payload, url: 'javascript:alert(1)' },
    });
    expect(insecure.text).not.toContain('javascript');
    expect(insecure.attachment).toBeUndefined();
    const cancelled = render({
      ...base,
      template: 'meeting_cancelled',
      locale: 'ar',
      payload: { ...payload, reason: 'سفر' },
    });
    expect(cancelled.text).toContain('السبب: سفر');
    expect(cancelled.text).not.toContain('meet.google.com');
    expect(cancelled.attachment?.content).toContain('STATUS:CANCELLED');
  });

  it('بريد الزائر بلا اسم: تحية عامة', () => {
    const r = render({
      template: 'inquiry_received',
      locale: 'ar',
      name: '',
      publicUrl: 'https://afaq.test',
      payload: { reference: 'INQ-2027-00001' },
    });
    expect(r.text.startsWith('مرحباً،')).toBe(true);
  });
});

describe('تذكير العربون', () => {
  it('الموعد بلا إزاحة منطقة زمنية، مع المبلغ والعملة', () => {
    const en = dueText('en', { dueOn: '2027-06-30', amount: '3000.00', currency: 'GBP' });
    expect(en).toContain('30 June 2027');
    expect(en).toContain('£3,000.00');
    expect(dueText('en', { dueOn: '2027-06-30', amount: null, currency: null })).toBe(
      '30 June 2027',
    );
    // عملة غير صالحة تُتجاهل بدل أن تكسر القالب
    expect(dueText('en', { dueOn: '2027-06-30', amount: '1', currency: '<x>' })).toBe(
      '30 June 2027',
    );
  });

  it('رسالة الطالب والمستشار تحمل المرجع والرابط', () => {
    const payload = {
      reference: 'AFQ-2027-00009',
      dueOn: '2027-06-30',
      amount: '3000',
      currency: 'GBP',
      studentName: 'Omar',
      path: '/admin/applications/1',
    };
    const s = render({ ...base, template: 'deposit_reminder', locale: 'ar', payload });
    expect(s.subject).toContain('AFQ-2027-00009');
    expect(s.telegram).toContain('https://afaq.test/admin/applications/1');
    const c = render({ ...base, template: 'deposit_reminder_staff', locale: 'en', payload });
    expect(c.subject).toContain('Omar');
    expect(c.text).toContain('30 June 2027');
  });

  it('حالات ما بعد القبول لها تسميات في البريد', () => {
    const r = render({
      ...base,
      template: 'application_status',
      locale: 'ar',
      payload: { path: '/portal', reference: 'R1', status: 'visa_granted' },
    });
    expect(r.subject).toContain('صدرت التأشيرة');
  });

  it('رسائل المتابعة: رابط الإيقاف بلغة المستلم، ووسوم الحملة، والرمز المشبوه مرفوض', () => {
    const payload = { step: 1, unsubscribeToken: 'dXNlcg.c2ln', path: '/portal/applications/1' };
    const ar = render({ ...base, template: 'follow_up_no_application', locale: 'ar', payload });
    expect(ar.unsubscribe?.pageUrl).toBe('https://afaq.test/unsubscribe#token=dXNlcg.c2ln');
    expect(ar.unsubscribe?.oneClickUrl).toBe(
      'https://afaq.test/api/v1/follow-ups/unsubscribe?t=dXNlcg.c2ln',
    );
    expect(ar.action?.url).toBe(
      'https://afaq.test/match?utm_source=follow_up&utm_medium=email&utm_campaign=no_application',
    );
    expect(toHtml(ar, 'ar')).toContain('https://afaq.test/unsubscribe#token=dXNlcg.c2ln');
    expect(toText(ar)).toContain('أوقفها من هنا');
    const en = render({
      ...base,
      template: 'follow_up_draft',
      locale: 'en',
      payload: { ...payload, step: 2, programEn: 'MBA' },
    });
    expect(en.unsubscribe?.pageUrl).toBe('https://afaq.test/unsubscribe?lang=en#token=dXNlcg.c2ln');
    expect(en.subject).toContain('Last reminder');
    expect(en.subject).toContain('MBA');
    for (const bad of ['', 'a"><script>.x', 'https://evil.test', 'a.b.c']) {
      expect(() =>
        render({
          ...base,
          template: 'follow_up_no_application',
          locale: 'ar',
          payload: { unsubscribeToken: bad },
        }),
      ).toThrow();
    }
  });
});
