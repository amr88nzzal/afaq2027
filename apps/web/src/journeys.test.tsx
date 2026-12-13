import { createMemoryHistory } from '@tanstack/react-router';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Me, Permission } from '@afaq/shared';
import { App } from './App';
import { authStore } from './auth/store';
import { setLang } from './i18n';
import { nextRule } from './pages/admin/meetings/AvailabilityPage';
import { safeRedirect } from './pages/auth/LoginPage';
import { createAppRouter } from './routes';
import { publicResponse } from './test/publicApi';

/** مراجعة رحلتي الطالب والموظف: ما أُصلح فيها */

let user: Me | null = null;
const calls: { method: string; url: string; body: unknown }[] = [];

const student: Me = {
  id: 's1',
  kind: 'student',
  email: 'layla@afaq.test',
  fullName: 'ليلى',
  mustChangePassword: false,
  locale: 'ar',
  emailVerified: true,
  totpEnabled: false,
  mfaSetupRequired: false,
  permissions: [],
};
const staff = (permissions: Permission[]): Me => ({
  ...student,
  id: 'u1',
  kind: 'staff',
  fullName: 'محرر',
  totpEnabled: true,
  permissions,
});

const renderAt = (path: string) => {
  const history = createMemoryHistory({ initialEntries: [path] });
  render(<App router={createAppRouter(history)} />);
  return history;
};

/** يحاكي عرض الجوال (كل استعلامات max-width تطابق) أو الشاشة الواسعة */
const setMobile = (mobile: boolean) => {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: (query: string) => ({
      matches: mobile && query.includes('max-width'),
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }),
  });
};

beforeEach(async () => {
  authStore.reset();
  user = null;
  calls.length = 0;
  setMobile(false);
  await setLang('ar');
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      calls.push({ method, url, body: init?.body ? JSON.parse(String(init.body)) : undefined });
      if (url.startsWith('/api/v1/auth/refresh')) {
        return user
          ? Response.json({ data: { accessToken: 'tok', expiresIn: 900, user } })
          : new Response(null, { status: 401 });
      }
      if (url === '/api/v1/auth/student/register') {
        user = student;
        return Response.json(
          { data: { accessToken: 'tok', expiresIn: 900, user } },
          { status: 201 },
        );
      }
      if (url.startsWith('/api/v1/admin/posts') && method === 'POST') {
        return Response.json({ data: { id: '11111111-1111-4111-8111-111111111111' } });
      }
      return publicResponse(url) ?? Response.json({ data: [] });
    }),
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  setMobile(false);
});

/** الأزرار والروابط في الرأس بترتيبها في الصفحة (وهو ترتيبها المرئي) */
const headerControls = () =>
  [...screen.getByRole('banner').querySelectorAll('a, button')]
    .filter((e) => !e.classList.contains('skip-link'))
    .map((e) => e.getAttribute('aria-label') ?? e.textContent);

describe('رأس الجوال', () => {
  it('الموقع العام: زر القائمة أولاً في الزاوية والشعار في الجهة المقابلة', async () => {
    setMobile(true);
    renderAt('/');
    await screen.findByRole('button', { name: 'القائمة' });
    const controls = headerControls();
    expect(controls[0]).toBe('القائمة');
    expect(controls.at(-1)).toMatch(/الصفحة الرئيسية|آفاق العالمية/);
  });

  it('الشاشة الواسعة: الشعار أولاً كما كان', async () => {
    renderAt('/');
    await screen.findAllByRole('link', { name: 'الجامعات' });
    expect(headerControls()[0]).toMatch(/الصفحة الرئيسية|آفاق العالمية/);
  });

  it('لوحة الإدارة: زر الدرج في الزاوية والشعار مقابله', async () => {
    setMobile(true);
    user = staff(['content.manage']);
    renderAt('/admin/articles');
    await screen.findByRole('button', { name: 'فتح القائمة' });
    const controls = headerControls();
    expect(controls[0]).toBe('فتح القائمة');
    expect(controls.at(-1)).toMatch(/الصفحة الرئيسية|آفاق العالمية/);
  });
});

describe('رحلة الطالب', () => {
  it('«قدّم الآن» ثم إنشاء حساب: يعود بعد التسجيل إلى التخصص المختار', async () => {
    const target = '/portal/applications/new?program=p1';
    const history = renderAt(`/login?redirect=${encodeURIComponent(target)}`);
    const link = await screen.findByRole('link', { name: /أنشئ حساباً/ });
    expect(decodeURIComponent(link.getAttribute('href')!)).toContain(`redirect=${target}`);
    await userEvent.click(link);
    await userEvent.type(await screen.findByLabelText(/^الاسم الكامل/), 'ليلى');
    await userEvent.type(screen.getByLabelText(/^البريد الإلكتروني/), 'layla@afaq.test');
    await userEvent.type(screen.getByLabelText(/^كلمة المرور/), 'Olive-Tree-River-9');
    await userEvent.click(screen.getByRole('checkbox'));
    await userEvent.click(screen.getByRole('button', { name: 'إنشاء الحساب' }));
    await waitFor(() => expect(history.location.pathname).toBe('/portal/applications/new'));
    expect(history.location.href).toContain('program=p1');
  });

  it('الوجهة بعد الدخول داخلية فقط', () => {
    expect(safeRedirect('/portal', '/x')).toBe('/portal');
    expect(safeRedirect('//evil.test', '/x')).toBe('/x');
    expect(safeRedirect('/\\evil.test', '/x')).toBe('/x');
    expect(safeRedirect('https://evil.test', '/x')).toBe('/x');
  });

  it('صفحة الاستشارة للطالب المسجَّل تحيله إلى بوابته بدل استفسار جديد', async () => {
    user = student;
    renderAt('/consultation');
    expect(await screen.findByRole('link', { name: 'احجز من بوابتي' })).toHaveAttribute(
      'href',
      '/portal/meetings',
    );
    expect(screen.queryByLabelText(/^البريد الإلكتروني/)).not.toBeInTheDocument();
  });
});

describe('رحلة الموظف', () => {
  it('الفترة الجديدة في اليوم التالي فلا تتداخل', () => {
    expect(nextRule([])).toEqual({ weekday: 0, startTime: '09:00', endTime: '17:00' });
    expect(nextRule([{ weekday: 6, startTime: '10:00', endTime: '14:00' }])).toEqual({
      weekday: 0,
      startTime: '10:00',
      endTime: '14:00',
    });
  });

  it('مقال بلا عنوان إنجليزي: يفتح تبويب الإنجليزية ويعلّم الحقل بدل رسالة عامة', async () => {
    user = staff(['content.manage']);
    renderAt('/admin/articles/new');
    await userEvent.type(await screen.findByLabelText(/^العنوان بالعربية/), 'مقال');
    await userEvent.click(screen.getByRole('button', { name: 'حفظ' }));
    expect(await screen.findByLabelText(/^العنوان بالإنجليزية/)).toHaveAttribute(
      'aria-invalid',
      'true',
    );
    expect(calls.some((c) => c.method === 'POST' && c.url === '/api/v1/admin/posts')).toBe(false);
    await userEvent.type(screen.getByLabelText(/^العنوان بالإنجليزية/), 'Article');
    await userEvent.click(screen.getByRole('button', { name: 'حفظ' }));
    await waitFor(() =>
      expect(
        calls.find((c) => c.method === 'POST' && c.url === '/api/v1/admin/posts')?.body,
      ).toMatchObject({ kind: 'article', titleAr: 'مقال', titleEn: 'Article' }),
    );
  });
});
