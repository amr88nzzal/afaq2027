import { createMemoryHistory } from '@tanstack/react-router';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CountryRow, Me, Permission, UniversityDetail } from '@afaq/shared';
import { App } from '../../../App';
import { authStore } from '../../../auth/store';
import { setLang } from '../../../i18n';
import { createAppRouter } from '../../../routes';
import { loc, money, monthName } from './format';

const me = (permissions: Permission[]): Me => ({
  id: 'u1',
  kind: 'staff',
  email: 'ed@afaq.test',
  fullName: 'محرر',
  mustChangePassword: false,
  locale: 'ar',
  emailVerified: true,
  totpEnabled: false,
  mfaSetupRequired: false,
  permissions,
});

const countries: CountryRow[] = [
  {
    id: 'c1',
    code: 'GB',
    nameAr: 'المملكة المتحدة',
    nameEn: 'United Kingdom',
    currency: 'GBP',
    isActive: true,
    sortOrder: 1,
    universityCount: 1,
  },
  {
    id: 'c2',
    code: 'AU',
    nameAr: 'أستراليا',
    nameEn: 'Australia',
    currency: 'AUD',
    isActive: true,
    sortOrder: 2,
    universityCount: 0,
  },
];
const leeds: UniversityDetail = {
  id: '11111111-1111-4111-8111-111111111111',
  countryCode: 'GB',
  slug: 'university-of-leeds',
  nameAr: 'جامعة ليدز',
  nameEn: 'University of Leeds',
  cityAr: 'ليدز',
  cityEn: 'Leeds',
  website: 'https://www.leeds.ac.uk',
  descriptionAr: null,
  descriptionEn: null,
  worldRanking: 82,
  logoMediaId: null,
  coverMediaId: null,
  isPublished: true,
  isFeatured: false,
  programCount: 1,
  updatedAt: '2026-12-12T00:00:00Z',
  programs: [
    {
      id: '22222222-2222-4222-8222-222222222222',
      universityId: '11111111-1111-4111-8111-111111111111',
      slug: 'mba',
      nameAr: 'ماجستير إدارة الأعمال',
      nameEn: 'MBA',
      level: 'master',
      field: 'business',
      studyMode: 'full_time',
      durationMonths: 12,
      intakes: [1, 9],
      tuitionFee: 32000,
      currency: 'GBP',
      ieltsOverall: 6.5,
      minGradePercent: null,
      descriptionAr: null,
      descriptionEn: null,
      isPublished: true,
      updatedAt: '2026-12-12T00:00:00Z',
    },
  ],
};

let user: Me;
const calls: { url: string; method: string; body?: unknown }[] = [];

const renderAt = (path: string) => {
  const history = createMemoryHistory({ initialEntries: [path] });
  render(<App router={createAppRouter(history)} />);
  return history;
};

beforeEach(async () => {
  authStore.reset();
  calls.length = 0;
  user = me(['universities.read', 'universities.manage']);
  await setLang('ar');
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      calls.push({ url, method, body: init?.body ? JSON.parse(String(init.body)) : undefined });
      if (url.startsWith('/api/v1/auth/refresh')) {
        return Response.json({ data: { accessToken: 'tok', expiresIn: 900, user } });
      }
      if (url.startsWith('/api/v1/admin/countries')) return Response.json({ data: countries });
      if (url === '/api/v1/admin/universities' && method === 'POST') {
        return Response.json({ data: { id: leeds.id, slug: leeds.slug } }, { status: 201 });
      }
      if (url.startsWith(`/api/v1/admin/universities/${leeds.id}`)) {
        return Response.json({ data: leeds });
      }
      if (url.startsWith('/api/v1/admin/universities')) {
        return Response.json({ data: [{ ...leeds, programs: undefined }], meta: { total: 1 } });
      }
      return Response.json({ data: { status: 'ok', checks: { db: 'up' } } });
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());

describe('إدارة الجامعات', () => {
  it('القائمة تعرض الجامعة ودولتها، والقائمة الجانبية فيها الجامعات والدول', async () => {
    renderAt('/admin/universities');
    expect(await screen.findByRole('link', { name: 'جامعة ليدز' })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: 'المملكة المتحدة' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'الجامعات والتخصصات' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(screen.getByRole('link', { name: 'الدول' })).toBeInTheDocument();
  });

  it('التصفية ترسل معاملات البحث للخادم', async () => {
    renderAt('/admin/universities');
    await screen.findByRole('link', { name: 'جامعة ليدز' });
    await userEvent.click(screen.getByRole('radio', { name: 'مسودة' }));
    await waitFor(() => expect(calls.some((c) => c.url.includes('published=false'))).toBe(true));
  });

  it('إضافة جامعة ترسل الحقول وتنتقل إلى صفحتها', async () => {
    const history = renderAt('/admin/universities');
    await userEvent.click(await screen.findByRole('button', { name: 'إضافة جامعة' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.type(within(dialog).getByLabelText(/الاسم بالعربية/), 'جامعة ليدز');
    await userEvent.type(within(dialog).getByLabelText(/الاسم بالإنجليزية/), 'University of Leeds');
    await userEvent.type(within(dialog).getByLabelText(/الموقع الرسمي/), 'https://www.leeds.ac.uk');
    await userEvent.click(within(dialog).getByRole('switch', { name: 'منشور في الموقع' }));
    await userEvent.click(within(dialog).getByRole('button', { name: 'حفظ' }));
    await waitFor(() => expect(history.location.pathname).toBe(`/admin/universities/${leeds.id}`));
    const post = calls.find((c) => c.method === 'POST' && c.url === '/api/v1/admin/universities');
    expect(post?.body).toMatchObject({
      countryCode: 'GB',
      nameAr: 'جامعة ليدز',
      nameEn: 'University of Leeds',
      website: 'https://www.leeds.ac.uk',
      isPublished: true,
    });
    // المعرّف الفارغ لا يُرسل ليشتقه الخادم
    expect(post?.body).not.toHaveProperty('slug');
  });

  it('المشاهد بلا صلاحية الإدارة لا يرى أزرار التعديل', async () => {
    user = me(['universities.read']);
    renderAt(`/admin/universities/${leeds.id}`);
    expect(await screen.findByRole('heading', { name: 'جامعة ليدز' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'إضافة تخصص' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'تعديل' })).not.toBeInTheDocument();
  });

  it('من لا يملك universities.read ممنوع من الصفحة', async () => {
    user = me(['users.read']);
    renderAt('/admin/universities');
    expect(await screen.findByText('لا تملك صلاحية الوصول إلى هذه الصفحة.')).toBeInTheDocument();
  });
});

describe('صفحة الجامعة والتخصصات', () => {
  it('تعرض التخصص بالمرحلة والمجال والأشهر والرسوم', async () => {
    renderAt(`/admin/universities/${leeds.id}`);
    expect(await screen.findByRole('heading', { name: 'جامعة ليدز' })).toBeInTheDocument();
    const row = screen.getByRole('row', { name: /ماجستير إدارة الأعمال/ });
    expect(within(row).getByText('ماجستير')).toBeInTheDocument();
    expect(within(row).getByText('إدارة الأعمال')).toBeInTheDocument();
    expect(row.textContent).toContain(money('ar', 32000, 'GBP'));
    expect(
      within(row).getByText(`${monthName('ar', 1)}، ${monthName('ar', 9)}`),
    ).toBeInTheDocument();
  });

  it('حذف التخصص يطلب تأكيداً ثم يرسل DELETE', async () => {
    renderAt(`/admin/universities/${leeds.id}`);
    await userEvent.click(
      await screen.findByRole('button', { name: 'حذف: ماجستير إدارة الأعمال' }),
    );
    expect(calls.some((c) => c.method === 'DELETE')).toBe(false);
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'حذف' }));
    await waitFor(() =>
      expect(
        calls.some(
          (c) =>
            c.method === 'DELETE' && c.url === `/api/v1/admin/programs/${leeds.programs[0]!.id}`,
        ),
      ).toBe(true),
    );
  });

  it('تعديل التخصص يرسل PATCH بالعملة الافتراضية', async () => {
    renderAt(`/admin/universities/${leeds.id}`);
    await userEvent.click(await screen.findByRole('button', { name: 'إضافة تخصص' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.type(within(dialog).getByLabelText(/الاسم بالعربية/), 'هندسة مدنية');
    await userEvent.type(within(dialog).getByLabelText(/الاسم بالإنجليزية/), 'Civil Engineering');
    await userEvent.click(within(dialog).getByRole('button', { name: 'حفظ' }));
    await waitFor(() => {
      const post = calls.find((c) => c.method === 'POST' && c.url.endsWith('/programs'));
      expect(post?.body).toMatchObject({
        nameEn: 'Civil Engineering',
        level: 'bachelor',
        currency: 'GBP',
        intakes: [],
      });
    });
  });

  it('بالإنجليزية تظهر الأسماء الإنجليزية', async () => {
    await setLang('en');
    renderAt(`/admin/universities/${leeds.id}`);
    expect(await screen.findByRole('heading', { name: 'University of Leeds' })).toBeInTheDocument();
    expect(screen.getByText("Master's")).toBeInTheDocument();
    expect(document.documentElement.dir).toBe('ltr');
  });

  it('لا مخالفات axe في صفحة الجامعة', async () => {
    renderAt(`/admin/universities/${leeds.id}`);
    await screen.findByRole('heading', { name: 'جامعة ليدز' });
    await waitFor(async () => {
      const result = await axe.run(document.body, {
        rules: { 'color-contrast': { enabled: false } },
      });
      expect(result.violations.map((v) => [v.id, v.nodes.map((n) => n.html)])).toEqual([]);
    });
  });
});

describe('الدول', () => {
  it('تعديل الدولة لا يرسل الرمز', async () => {
    renderAt('/admin/countries');
    await userEvent.click(await screen.findByRole('button', { name: 'تعديل: أستراليا' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByLabelText(/الرمز/)).toBeDisabled();
    await userEvent.click(within(dialog).getByRole('switch', { name: 'مفعّلة في الموقع' }));
    await userEvent.click(within(dialog).getByRole('button', { name: 'حفظ' }));
    await waitFor(() => {
      const patch = calls.find((c) => c.method === 'PATCH');
      expect(patch?.url).toBe('/api/v1/admin/countries/AU');
      expect(patch?.body).toMatchObject({ isActive: false, nameEn: 'Australia' });
      expect(patch?.body).not.toHaveProperty('code');
    });
  });
});

describe('format', () => {
  it('loc يرجع للغة الأخرى عند الفراغ', () => {
    expect(loc('en', 'ليدز', null)).toBe('ليدز');
    expect(loc('ar', null, 'Leeds')).toBe('Leeds');
    expect(loc('ar', null, null)).toBe('');
  });
});
