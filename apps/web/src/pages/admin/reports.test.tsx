import { createMemoryHistory } from '@tanstack/react-router';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Me, Permission, ReportDashboard, VisitsReport } from '@afaq/shared';
import { App } from '../../App';
import { authStore } from '../../auth/store';
import { setLang } from '../../i18n';
import { createAppRouter } from '../../routes';
import { presetRange } from '../../features/reports/api';

const me = (permissions: Permission[]): Me => ({
  id: 'u1',
  kind: 'staff',
  email: 'boss@afaq.test',
  fullName: 'مديرة',
  mustChangePassword: false,
  locale: 'ar',
  emailVerified: true,
  totpEnabled: true,
  mfaSetupRequired: false,
  permissions,
});

const dashboard: ReportDashboard = {
  range: { from: '2026-01-01', to: '2026-03-31', tz: 'UTC' },
  kpis: {
    submitted: 40,
    offers: 12,
    visaGranted: 5,
    enrolled: 3,
    newStudents: 25,
    newInquiries: 80,
    convertedInquiries: 20,
    meetingsCompleted: 30,
    meetingsNoShow: 4,
    openApplications: 55,
    unassignedApplications: 6,
    depositsDueSoon: 2,
  },
  funnel: [
    { stage: 'submitted', count: 40 },
    { stage: 'offer', count: 10 },
    { stage: 'visa_granted', count: 4 },
    { stage: 'enrolled', count: 2 },
  ],
  byStatus: [
    { status: 'under_review', count: 20 },
    { status: 'conditional_offer', count: 10 },
  ],
  monthly: [
    { month: '2026-01', submitted: 10, offers: 2, inquiries: 30 },
    { month: '2026-02', submitted: 15, offers: 5, inquiries: 25 },
    { month: '2026-03', submitted: 15, offers: 5, inquiries: 25 },
  ],
  byCountry: [
    { code: 'GB', count: 30 },
    { code: 'AU', count: 10 },
  ],
  topUniversities: [{ nameAr: 'ليدز', nameEn: 'Leeds', count: 12, offers: 6 }],
  byCounselor: [
    { counselorId: 'c1', name: 'هالة', open: 30, submitted: 25, offers: 8 },
    { counselorId: null, name: null, open: 6, submitted: 3, offers: 0 },
  ],
  inquiriesBySource: [{ source: 'contact_form', count: 60 }],
  inquiriesByStatus: [{ status: 'converted', count: 20 }],
};

const visitsReady: VisitsReport = {
  configured: true,
  range: { from: '2026-01-01', to: '2026-03-31', tz: 'UTC' },
  totals: {
    visitors: 400,
    visits: 500,
    pageviews: 1200,
    bounceRate: 40,
    avgVisitSeconds: 95,
    previous: { visitors: 320, visits: 450, pageviews: 1300 },
  },
  series: [
    { date: '2026-01-01', pageviews: 600, visitors: 200 },
    { date: '2026-01-02', pageviews: 600, visitors: 200 },
  ],
  pages: [{ key: '/programs', count: 300 }],
  programs: [
    {
      key: '/universities/leeds/programs/mba',
      count: 42,
      nameAr: 'ماجستير إدارة الأعمال',
      nameEn: 'MBA',
      universityAr: 'جامعة ليدز',
      universityEn: 'University of Leeds',
    },
  ],
  referrers: [{ key: 'google.com', count: 90 }],
  utmSources: [{ key: 'instagram', count: 30 }],
  utmCampaigns: [],
  countries: [{ key: 'SA', count: 150 }],
  devices: [{ key: 'mobile', count: 280 }],
  events: [
    { key: 'apply_click', count: 40 },
    { key: 'register', count: 20 },
  ],
};
let visits: VisitsReport = visitsReady;

let user: Me;
const calls: string[] = [];

const renderAt = (path: string) => {
  const history = createMemoryHistory({ initialEntries: [path] });
  render(<App router={createAppRouter(history)} />);
  return history;
};

beforeEach(async () => {
  authStore.reset();
  calls.length = 0;
  user = me(['reports.read', 'applications.read']);
  visits = visitsReady;
  await setLang('ar');
  URL.createObjectURL = vi.fn(() => 'blob:x');
  URL.revokeObjectURL = vi.fn();
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      calls.push(url);
      if (url.startsWith('/api/v1/auth/refresh')) {
        return Response.json({ data: { accessToken: 'tok', expiresIn: 900, user } });
      }
      if (url.startsWith('/api/v1/admin/reports/dashboard'))
        return Response.json({ data: dashboard });
      if (url.startsWith('/api/v1/admin/reports/visits')) return Response.json({ data: visits });
      if (url.startsWith('/api/v1/admin/reports/export/')) {
        return new Response('﻿"a"\r\n', { headers: { 'content-type': 'text/csv' } });
      }
      return Response.json({ data: [] });
    }),
  );
});

describe('المؤشرات والتقارير', () => {
  it('تعرض المؤشرات والرسوم والجداول', async () => {
    renderAt('/admin/reports');
    expect(
      await screen.findByRole('heading', { name: 'المؤشرات والتقارير', level: 1 }),
    ).toBeVisible();
    const offers = await screen.findByRole('article', { name: 'قبولات' });
    expect(within(offers).getByText('12')).toBeInTheDocument();
    expect(
      within(offers).getByText('نسبة القبول لطلبات الفترة: \u206625%\u2069'),
    ).toBeInTheDocument();
    expect(screen.getByText('تحوّل منها 20 لطلاب (\u206625%\u2069)')).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'حصل على قبول: 25%' })).toBeInTheDocument();
    expect(screen.getByText('ليدز')).toBeInTheDocument();
    expect(screen.getByText('بلا مستشار')).toBeInTheDocument();
    expect(screen.getByText('قيد المراجعة')).toBeInTheDocument();
    // الطلب بالفترة الافتراضية (90 يوماً) ومنطقة المتصفح
    const { from, to } = presetRange('90');
    expect(calls.some((c) => c.includes(`from=${from}&to=${to}&tz=`))).toBe(true);
  });

  it('تغيّر الفترة وتصدّر حسب الصلاحية فقط', async () => {
    renderAt('/admin/reports');
    await screen.findByRole('article', { name: 'قبولات' });
    await userEvent.click(screen.getByText('هذه السنة'));
    const { from } = presetRange('year');
    await waitFor(() => expect(calls.some((c) => c.includes(`from=${from}`))).toBe(true));
    await screen.findByRole('article', { name: 'قبولات' });

    const group = screen.getByRole('group', { name: 'تصدير CSV' });
    expect(within(group).getByRole('button', { name: 'ملخص المؤشرات' })).toBeInTheDocument();
    // يملك applications.read دون inquiries.read
    expect(within(group).queryByRole('button', { name: 'الاستفسارات في الفترة' })).toBeNull();
    await userEvent.click(within(group).getByRole('button', { name: 'الطلبات المقدَّمة في الفترة' }));
    await waitFor(() =>
      expect(
        calls.some(
          (c) =>
            c.startsWith('/api/v1/admin/reports/export/applications?') && c.includes('lang=ar'),
        ),
      ).toBe(true),
    );
  });

  it('بلا reports.read: لا رابط ولا صفحة ولا لمحة في الرئيسية', async () => {
    user = me(['applications.read']);
    renderAt('/admin/reports');
    expect(await screen.findByText('لا تملك صلاحية الوصول إلى هذه الصفحة.')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'المؤشرات والتقارير' })).toBeNull();
    expect(calls.some((c) => c.includes('/reports/dashboard'))).toBe(false);
  });

  it('الرئيسية تعرض لمحة آخر 30 يوماً لصاحب الصلاحية', async () => {
    renderAt('/admin');
    expect(await screen.findByRole('heading', { name: 'آخر 30 يوماً' })).toBeVisible();
    expect(await screen.findByRole('article', { name: 'طلبات مفتوحة الآن' })).toBeInTheDocument();
    expect(screen.queryByRole('article', { name: 'تأشيرات صادرة' })).toBeNull();
    const { from } = presetRange('30');
    expect(calls.some((c) => c.includes(`from=${from}`))).toBe(true);
  });

  it('قسم الزيارات: أرقام Umami والتغير والتخصصات والقمع', async () => {
    renderAt('/admin/reports');
    expect(await screen.findByRole('heading', { name: 'الزيارات', level: 2 })).toBeVisible();
    const visitors = await screen.findByRole('article', { name: 'الزوار' });
    expect(within(visitors).getByText('400')).toBeInTheDocument();
    expect(within(visitors).getByText('\u2066+25%\u2069 عن الفترة السابقة')).toBeInTheDocument();
    expect(
      within(screen.getByRole('article', { name: 'مشاهدات الصفحات' })).getByText(
        '\u2066-8%\u2069 عن الفترة السابقة',
      ),
    ).toBeInTheDocument();
    expect(
      within(screen.getByRole('article', { name: 'متوسط مدة الزيارة' })).getByText('1:35'),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'ماجستير إدارة الأعمال' })).toHaveAttribute(
      'href',
      '/universities/leeds/programs/mba',
    );
    expect(screen.getByText('ضغط «قدّم الآن» (10%)')).toBeInTheDocument();
    expect(screen.getByText('المملكة العربية السعودية')).toBeInTheDocument();
    expect(screen.getByText('جوال')).toBeInTheDocument();
    expect(calls.some((c) => c.startsWith('/api/v1/admin/reports/visits?from='))).toBe(true);
  });

  it('قسم الزيارات غير المضبوط يشرح الخطوة التالية', async () => {
    visits = { configured: false, reason: 'no_api_key' };
    renderAt('/admin/reports');
    expect(await screen.findByText('مفتاح واجهة Umami غير مضبوط على الخادم')).toBeInTheDocument();
    expect(screen.queryByRole('article', { name: 'الزوار' })).toBeNull();
  });

  it('لا مخالفات axe', async () => {
    renderAt('/admin/reports');
    await screen.findByRole('article', { name: 'قبولات' });
    await waitFor(async () => {
      const result = await axe.run(document.body, {
        rules: { 'color-contrast': { enabled: false } },
      });
      expect(result.violations.map((v) => [v.id, v.nodes.map((n) => n.html)])).toEqual([]);
    });
  });

  it('بالإنجليزية', async () => {
    await setLang('en');
    renderAt('/admin/reports');
    expect(
      await screen.findByRole('heading', { name: 'Metrics and reports', level: 1 }),
    ).toBeVisible();
    expect(await screen.findByText('Counselor workload')).toBeInTheDocument();
  });
});
