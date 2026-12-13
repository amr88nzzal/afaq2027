import type { AuditRow } from '@afaq/shared';
import { describe, expect, it } from 'vitest';
import { i18n } from '../../i18n';
import { ar } from '../../i18n/ar';
import { describeAudit } from './describe';

const row = (over: Partial<AuditRow>): AuditRow => ({
  id: '1',
  at: '2026-12-13T21:47:25.36+00:00',
  actorId: null,
  actorName: null,
  actorKind: 'staff',
  action: 'update',
  entity: 'users',
  entityId: null,
  before: null,
  after: null,
  ip: null,
  refs: {},
  ...over,
});

const USER = '11111111-1111-4111-8111-111111111111';
const ROLE = '22222222-2222-4222-8222-222222222222';
const refs = {
  [USER]: { ar: 'محمد نور', en: 'Mohammad Nour' },
  [ROLE]: { ar: 'مستشار', en: 'Counselor' },
};

const d = (r: AuditRow, lang: 'ar' | 'en' = 'ar') => describeAudit(r, i18n.getFixedT(lang), lang);

/** لا رموز برمجية ولا JSON في أي سطر معروض */
const looksRaw = (s: string) => /[{}"]|\bnull\b|\b[a-z]+[A-Z][a-z]+|=>|→|T\d{2}:\d{2}/.test(s);

describe('شرح أحداث سجل التدقيق', () => {
  it('إيقاف التحقق الثنائي جملة واضحة بدل totpEnabledAt → null', () => {
    const out = d(
      row({
        entityId: USER,
        refs,
        before: { fullName: 'محمد نور', totpEnabledAt: '2026-12-13T21:47:25.36+00:00' },
        after: { fullName: 'محمد نور', totpEnabledAt: null },
      }),
    );
    expect(out.target).toBe('محمد نور');
    expect(out.lines).toEqual(['أوقف التحقق الثنائي']);
    expect(
      d(
        row({ before: { totpEnabledAt: null }, after: { totpEnabledAt: '2026-12-14T00:00:00Z' } }),
        'en',
      ).lines,
    ).toEqual(['Turned on two-step verification']);
  });

  it('الدخول بالتحقق الثنائي بدل {"mfa":"totp"}', () => {
    expect(d(row({ action: 'login', after: { mfa: 'totp' } })).lines).toEqual([
      'دخل بكلمة المرور ورمز تطبيق المصادقة',
    ]);
    expect(d(row({ action: 'login', after: { mfa: 'recovery' } }), 'en').lines).toEqual([
      'Signed in with a password and a recovery code',
    ]);
  });

  it('أحداث بلا حمولة تأخذ شرحاً من نوعها', () => {
    expect(d(row({ action: 'totp_disabled', entityId: USER, refs })).lines[0]).toMatch(
      /أوقف التحقق الثنائي/,
    );
    expect(d(row({ action: 'mfa_challenge' })).lines[0]).toMatch(/كلمة المرور صحيحة/);
  });

  it('كل إجراء معروف له اسم وشرح بالعربية والإنجليزية', () => {
    for (const action of Object.keys(ar.admin.audit.actions)) {
      if (['insert', 'update', 'delete'].includes(action)) continue;
      expect(ar.admin.audit.hints, action).toHaveProperty(action);
    }
  });

  it('محاولات الفشل والقفل تذكر العدد', () => {
    expect(d(row({ action: 'login_failed', after: { failed: 3 } })).lines[0]).toBe(
      'كلمة مرور خاطئة (المحاولة الفاشلة رقم 3)',
    );
    expect(d(row({ action: 'account_locked', after: { failed: 5 } }), 'en').lines[0]).toBe(
      'Account temporarily locked after 5 failed attempts in a row',
    );
    expect(
      d(
        row({
          action: 'login_failed',
          entity: 'auth',
          after: { kind: 'student', reason: 'unknown_account' },
        }),
      ).lines[0],
    ).toBe('محاولة دخول إلى بوابة الطلاب ببريد غير مسجّل');
    expect(
      d(
        row({
          action: 'password_reset_requested',
          entity: 'auth',
          after: { kind: 'staff', sent: false },
        }),
        'en',
      ).lines[0],
    ).toMatch(/not registered in the staff dashboard; nothing was sent/);
  });

  it('تصدير التقارير يذكر التقرير والفترة وعدد الصفوف', () => {
    const [line] = d(
      row({
        action: 'export',
        entity: 'reports',
        after: {
          report: 'applications',
          from: '2026-01-01',
          to: '2026-03-31',
          tz: 'UTC',
          lang: 'ar',
          rows: 1200,
        },
      }),
      'en',
    ).lines;
    expect(line).toBe(
      'Exported “Applications submitted in range” for 1 Jan 2026 to 31 Mar 2026: 1,200 rows',
    );
  });

  it('الأدوار والصلاحيات بالأسماء لا بالمعرّفات', () => {
    expect(
      d(
        row({
          action: 'insert',
          entity: 'role_permissions',
          entityId: ROLE,
          refs,
          after: { roleId: ROLE, permission: 'students.read' },
        }),
      ).lines,
    ).toEqual(['مُنحت صلاحية «عرض الطلاب» للدور مستشار']);
    expect(
      d(
        row({
          action: 'delete',
          entity: 'user_roles',
          entityId: USER,
          refs,
          before: { userId: USER, roleId: ROLE },
        }),
        'en',
      ).lines,
    ).toEqual(['Took the Counselor role from Mohammad Nour']);
  });

  it('تعديل حقول عادية: تسمية مترجمة وقيم منسّقة', () => {
    const out = d(
      row({
        entity: 'applications',
        before: { reference: 'A-1', status: 'submitted', counselorId: null, intakeMonth: 9 },
        after: { reference: 'A-1', status: 'under_review', counselorId: USER, intakeMonth: 1 },
        refs,
      }),
    );
    expect(out.target).toBe('A-1');
    expect(out.lines).toEqual([
      'الحالة: من مقدَّم إلى قيد المراجعة',
      'المستشار: محمد نور',
      'شهر البدء: من سبتمبر إلى يناير',
    ]);
  });

  it('النصوص الطويلة لا تُعرض، والحقول المخفية لا تظهر', () => {
    const out = d(
      row({
        entity: 'universities',
        before: { nameAr: 'جامعة', descriptionAr: 'قديم', updatedAt: 'x' },
        after: { nameAr: 'جامعة', descriptionAr: 'جديد', updatedAt: 'y' },
      }),
    );
    expect(out.target).toBe('جامعة');
    expect(out.lines).toEqual(['عُدِّل نص الوصف (عربي)']);
  });

  it('إضافة عنصر: حقوله المهمة بلا معرّفات ولا JSON', () => {
    const out = d(
      row({
        action: 'insert',
        entity: 'programs',
        after: {
          id: 'x',
          nameAr: 'إدارة أعمال',
          nameEn: 'Business',
          level: 'master',
          intakes: [1, 9],
          isPublished: false,
          descriptionAr: 'نص طويل',
          createdAt: '2026-12-13T10:00:00Z',
        },
      }),
    );
    expect(out.target).toBe('إدارة أعمال');
    expect(out.lines).toEqual(['المرحلة: ماجستير', 'مواعيد البدء: يناير، سبتمبر']);
  });

  it('إعدادات الموقع: تُقارن مفاتيح القيمة', () => {
    const out = d(
      row({
        entity: 'site_settings',
        before: { key: 'seo', value: { titleAr: 'أ', allowIndexing: false } },
        after: { key: 'seo', value: { titleAr: 'ب', allowIndexing: true } },
      }),
    );
    expect(out.target).toBe('محركات البحث');
    expect(out.lines).toEqual(['العنوان (عربي): من أ إلى ب', 'سُمح لمحركات البحث بالفهرسة']);
  });

  it('مسح بيانات الطالب', () => {
    expect(
      d(
        row({
          action: 'erase',
          after: { applications: 2, documents: 3, inquiries: 1, meetings: 0 },
        }),
      ).lines,
    ).toEqual([
      'مُسحت البيانات الشخصية للطالب نهائياً',
      'شمل المسح: 2 طلب، 3 مستند، 1 استفسار، 0 اجتماع',
    ]);
    expect(d(row({ before: { erased: true }, after: { erased: true } })).lines).toEqual([
      'أُزيلت التفاصيل عند مسح بيانات الطالب',
    ]);
  });

  it('حقل جديد غير مترجم يظهر بكلمات لا باسمه البرمجي', () => {
    const out = d(row({ before: { someNewField: 'a' }, after: { someNewField: 'b' } }), 'en');
    expect(out.lines).toEqual(['some new field: from a to b']);
  });

  it('لا يظهر JSON أو اسم حقل برمجي لأي جدول مدقَّق', () => {
    const samples: Partial<AuditRow>[] = [
      {
        entity: 'meetings',
        action: 'insert',
        after: {
          counselorId: USER,
          counselorName: 'م',
          startsAt: '2026-12-20T10:00:00Z',
          endsAt: '2026-12-20T10:30:00Z',
          status: 'scheduled',
          bookedBy: 'visitor',
          sequence: 0,
        },
      },
      {
        entity: 'counselor_availability',
        action: 'insert',
        after: {
          counselorId: USER,
          weekday: 0,
          startTime: '09:00:00',
          endTime: '13:00:00',
          timezone: 'Asia/Amman',
        },
      },
      {
        entity: 'counselor_time_off',
        action: 'delete',
        before: {
          counselorId: USER,
          startsAt: '2026-12-20T00:00:00Z',
          endsAt: '2026-12-22T00:00:00Z',
        },
      },
      {
        entity: 'documents',
        action: 'insert',
        after: {
          originalName: 'passport.pdf',
          category: 'passport',
          sizeBytes: 204800,
          mimeType: 'application/pdf',
        },
      },
      {
        entity: 'application_post_offer',
        action: 'update',
        before: { depositDueOn: null },
        after: { depositDueOn: '2027-01-15' },
      },
      {
        entity: 'student_profiles',
        action: 'update',
        before: { nationality: 'JO', gender: null },
        after: { nationality: 'SA', gender: 'female' },
      },
      {
        entity: 'inquiries',
        action: 'update',
        before: { status: 'new', assignedTo: null },
        after: { status: 'closed', closeReason: 'spam', assignedTo: USER },
      },
      {
        entity: 'posts',
        action: 'update',
        before: { kind: 'page', isPublished: false },
        after: { kind: 'article', isPublished: true },
      },
      {
        entity: 'users',
        action: 'insert',
        after: {
          kind: 'staff',
          email: 'a@b.c',
          fullName: 'س',
          status: 'active',
          mustChangePassword: true,
          locale: 'ar',
        },
      },
    ];
    for (const lang of ['ar', 'en'] as const) {
      for (const s of samples) {
        const out = d(row({ refs, ...s }), lang);
        expect(out.lines.length, `${s.entity} ${lang}`).toBeGreaterThan(0);
        for (const line of out.lines) expect(looksRaw(line), `${s.entity}: ${line}`).toBe(false);
      }
    }
  });
});
