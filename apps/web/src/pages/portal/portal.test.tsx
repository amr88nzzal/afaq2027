import { createMemoryHistory } from '@tanstack/react-router';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  ApplicationDetail,
  ApplicationRow,
  Me,
  PublicProgramRow,
  StudentProfile,
} from '@afaq/shared';
import { App } from '../../App';
import { authStore } from '../../auth/store';
import { setLang } from '../../i18n';
import { createAppRouter } from '../../routes';
import { monthName } from '../admin/catalog/format';

const student: Me = {
  id: 's1',
  kind: 'student',
  email: 'sara@afaq.test',
  fullName: 'سارة',
  mustChangePassword: false,
  locale: 'ar',
  emailVerified: true,
  totpEnabled: false,
  mfaSetupRequired: false,
  permissions: [],
};
const APP_ID = '33333333-3333-4333-8333-333333333333';
const PROGRAM_ID = '22222222-2222-4222-8222-222222222222';
const year = new Date().getUTCFullYear() + 1;

const profile: StudentProfile = {
  userId: 's1',
  email: 'sara@afaq.test',
  fullName: 'سارة',
  phone: null,
  dateOfBirth: null,
  gender: null,
  nationality: null,
  residenceCountry: null,
  city: null,
  educationLevel: null,
  institution: null,
  gpa: null,
  graduationYear: null,
  englishTest: null,
  englishScore: null,
  preferredLevel: null,
  about: null,
  createdAt: '2026-12-01T00:00:00Z',
};
const row: ApplicationRow = {
  id: APP_ID,
  reference: 'AFQ-2026-00001',
  studentId: 's1',
  studentName: 'سارة',
  studentEmail: 'sara@afaq.test',
  programId: PROGRAM_ID,
  programNameAr: 'ماجستير إدارة الأعمال',
  programNameEn: 'MBA',
  programLevel: 'master',
  universityNameAr: 'جامعة ليدز',
  universityNameEn: 'University of Leeds',
  countryCode: 'GB',
  status: 'draft',
  intakeYear: year,
  intakeMonth: 9,
  counselorId: null,
  counselorName: null,
  submittedAt: null,
  createdAt: '2026-12-10T00:00:00Z',
  updatedAt: '2026-12-10T00:00:00Z',
};
let detail: ApplicationDetail;
const program: PublicProgramRow = {
  id: PROGRAM_ID,
  universityId: 'u1',
  slug: 'mba',
  nameAr: 'ماجستير إدارة الأعمال',
  nameEn: 'MBA',
  level: 'master',
  field: 'business',
  studyMode: 'full_time',
  durationMonths: 12,
  intakes: [1, 9],
  tuitionFee: null,
  currency: null,
  ieltsOverall: null,
  minGradePercent: null,
  descriptionAr: null,
  descriptionEn: null,
  updatedAt: '2026-12-12T00:00:00Z',
  university: {
    slug: 'leeds',
    nameAr: 'جامعة ليدز',
    nameEn: 'University of Leeds',
    countryCode: 'GB',
    cityAr: null,
    cityEn: null,
    logoMediaId: null,
    worldRanking: null,
  },
};

const calls: { url: string; method: string; body?: unknown; headers?: Record<string, string> }[] =
  [];
const renderAt = (path: string) => {
  const history = createMemoryHistory({ initialEntries: [path] });
  render(<App router={createAppRouter(history)} />);
  return history;
};

beforeEach(async () => {
  authStore.reset();
  calls.length = 0;
  detail = {
    ...row,
    statement: null,
    events: [
      {
        id: '1',
        actorName: 'سارة',
        actorKind: 'student',
        fromStatus: null,
        toStatus: 'draft',
        note: null,
        createdAt: '2026-12-10T00:00:00Z',
      },
    ],
    messages: [],
    documents: [],
    postOffer: null,
  };
  await setLang('ar');
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      const isJson = typeof init?.body === 'string';
      calls.push({
        url,
        method,
        body: isJson ? JSON.parse(init!.body as string) : init?.body,
        headers: init?.headers as Record<string, string>,
      });
      if (url.startsWith('/api/v1/auth/refresh')) {
        return Response.json({ data: { accessToken: 'tok', expiresIn: 900, user: student } });
      }
      if (url === '/api/v1/portal/profile') return Response.json({ data: profile });
      if (url === '/api/v1/portal/applications' && method === 'POST') {
        return Response.json({ data: { id: APP_ID, reference: row.reference } }, { status: 201 });
      }
      if (url === '/api/v1/portal/applications') return Response.json({ data: [row] });
      if (url.startsWith(`/api/v1/portal/applications/${APP_ID}/`)) {
        return new Response(null, { status: 204 });
      }
      if (url === `/api/v1/portal/applications/${APP_ID}`) return Response.json({ data: detail });
      if (url.startsWith('/api/v1/portal/documents') && method === 'POST') {
        return Response.json({ data: {} }, { status: 201 });
      }
      if (url.startsWith('/api/v1/portal/documents')) return Response.json({ data: [] });
      if (url.startsWith('/api/v1/catalog/programs')) {
        return Response.json({ data: [program], meta: { total: 1 } });
      }
      return Response.json({ data: { status: 'ok', checks: { db: 'up' } } });
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());

describe('بوابة الطالب', () => {
  it('اللوحة تعرض تنبيه إكمال الملف وبطاقة الطلب بحالته، بلا مخالفات axe', async () => {
    renderAt('/portal');
    expect(await screen.findByText(/أكمل ملفك الشخصي/)).toBeInTheDocument();
    const link = await screen.findByRole('link', { name: 'ماجستير إدارة الأعمال' });
    const card = link.closest('article')!;
    expect(within(card as HTMLElement).getByText('مسودة')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'طلباتي' })).toHaveAttribute('aria-current', 'page');
    await waitFor(async () => {
      const result = await axe.run(document.body, {
        rules: { 'color-contrast': { enabled: false } },
      });
      expect(result.violations.map((v) => v.id)).toEqual([]);
    });
  });

  it('طلب جديد: يبحث عن التخصص ويقصر الأشهر على مواعيده ثم ينشئ المسودة', async () => {
    const history = renderAt('/portal/applications/new');
    await userEvent.click(
      (await screen.findAllByLabelText(/^التخصص/)).find((e) => e.tagName === 'INPUT')!,
    );
    await userEvent.click(await screen.findByText('ماجستير إدارة الأعمال — جامعة ليدز'));
    await userEvent.click(
      screen.getAllByLabelText(/^شهر البدء/).find((e) => e.tagName === 'INPUT')!,
    );
    // أشهر البدء المعلنة للتخصص فقط (يناير وسبتمبر)
    const texts = [...document.querySelectorAll('[role=option]')].map((o) => o.textContent);
    expect(texts).toContain(monthName('ar', 9));
    expect(texts).not.toContain(monthName('ar', 2));
    await userEvent.click(await screen.findByText(monthName('ar', 9)));
    await userEvent.click(screen.getByRole('button', { name: 'حفظ كمسودة' }));
    await waitFor(() => expect(history.location.pathname).toBe(`/portal/applications/${APP_ID}`));
    const post = calls.find((c) => c.method === 'POST' && c.url === '/api/v1/portal/applications');
    expect(post?.body).toEqual({ programId: PROGRAM_ID, intakeYear: year, intakeMonth: 9 });
  });

  it('تقديم المسودة يطلب تأكيداً ثم يرسل submit', async () => {
    renderAt(`/portal/applications/${APP_ID}`);
    await userEvent.click(await screen.findByRole('button', { name: 'تقديم الطلب' }));
    expect(calls.some((c) => c.url.endsWith('/submit'))).toBe(false);
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'تأكيد' }));
    await waitFor(() =>
      expect(calls.some((c) => c.method === 'POST' && c.url.endsWith(`${APP_ID}/submit`))).toBe(
        true,
      ),
    );
  });

  it('طلب الاستكمال يظهر تنبيهاً وزر إعادة التقديم والسحب، والملاحظة في السجل', async () => {
    detail = {
      ...detail,
      status: 'action_required',
      events: [
        ...detail.events,
        {
          id: '2',
          actorName: 'المستشار',
          actorKind: 'staff',
          fromStatus: 'under_review',
          toStatus: 'action_required',
          note: 'أرفق كشف الدرجات',
          createdAt: '2026-12-11T00:00:00Z',
        },
      ],
    };
    renderAt(`/portal/applications/${APP_ID}`);
    expect(await screen.findByText(/يطلب فريق القبول استكمال/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'إعادة التقديم' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'سحب الطلب' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'حذف المسودة' })).not.toBeInTheDocument();
    expect(screen.getByText('أرفق كشف الدرجات')).toBeInTheDocument();
  });

  it('رفع مستند يرسل الملف خاماً مع نوعه واسمه', async () => {
    renderAt(`/portal/applications/${APP_ID}`);
    await userEvent.click(
      (await screen.findAllByLabelText(/^نوع المستند/)).find((e) => e.tagName === 'INPUT')!,
    );
    await userEvent.click(await screen.findByText('جواز السفر'));
    const file = new File(['%PDF-1.7'], 'جواز.pdf', { type: 'application/pdf' });
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    await userEvent.upload(input, file);
    await userEvent.click(screen.getByRole('button', { name: 'رفع' }));
    await waitFor(() =>
      expect(calls.some((c) => c.method === 'POST' && c.url.includes('documents'))).toBe(true),
    );
    const up = calls.find((c) => c.method === 'POST' && c.url.includes('documents'))!;
    expect(up.url).toBe(`/api/v1/portal/documents?category=passport&applicationId=${APP_ID}`);
    expect(up.headers?.['x-file-name']).toBe(encodeURIComponent('جواز.pdf'));
    expect(up.headers?.['content-type']).toBe('application/octet-stream');
  });

  it('الموظف ممنوع من البوابة', async () => {
    const staff = { ...student, kind: 'staff' as const };
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json({ data: { accessToken: 'tok', expiresIn: 900, user: staff } }),
      ),
    );
    renderAt('/portal');
    expect(await screen.findByText('لا تملك صلاحية الوصول إلى هذه الصفحة.')).toBeInTheDocument();
    expect(screen.queryByText(/طلباتي/)).not.toBeInTheDocument();
  });

  it('ما بعد القبول: تنبيه موعد العربون والخطوات، بلا أدوات تعديل وبلا مخالفات axe', async () => {
    const due = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);
    detail = {
      ...detail,
      status: 'unconditional_offer',
      countryCode: 'AU',
      postOffer: {
        depositAmount: 5000,
        depositCurrency: 'AUD',
        depositDueOn: due,
        depositPaidOn: null,
        casNumber: null,
        casIssuedOn: null,
        visaReference: null,
        visaAppliedOn: null,
        visaBiometricsOn: null,
        visaDecisionOn: null,
        updatedAt: '2027-06-10T00:00:00Z',
      },
    };
    renderAt(`/portal/applications/${APP_ID}`);
    expect(await screen.findByText(/موعد دفع العربون/)).toBeInTheDocument();
    expect(screen.getAllByText(/إيصال العربون/).length).toBeGreaterThan(0);
    expect(screen.getByText('طلب التأشيرة')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'تعديل التفاصيل' })).not.toBeInTheDocument();
    await waitFor(async () => {
      const result = await axe.run(document.body, {
        rules: { 'color-contrast': { enabled: false } },
      });
      expect(result.violations.map((v) => v.id)).toEqual([]);
    });
  });

  it('ما بعد القبول: فات الموعد، ورفض التأشيرة يظهر تنبيهاً', async () => {
    detail = {
      ...detail,
      status: 'visa_refused',
      postOffer: {
        depositAmount: null,
        depositCurrency: null,
        depositDueOn: null,
        depositPaidOn: null,
        casNumber: null,
        casIssuedOn: null,
        visaReference: null,
        visaAppliedOn: '2027-06-01',
        visaBiometricsOn: null,
        visaDecisionOn: '2027-06-20',
        updatedAt: '2027-06-20T00:00:00Z',
      },
    };
    renderAt(`/portal/applications/${APP_ID}`);
    expect(await screen.findByText(/سيتواصل معك مستشارك/)).toBeInTheDocument();
    expect(screen.getByText('تاريخ القرار')).toBeInTheDocument();
  });
});
