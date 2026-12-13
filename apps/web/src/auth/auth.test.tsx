import { createMemoryHistory } from '@tanstack/react-router';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Me, Session } from '@afaq/shared';
import { App } from '../App';
import { setLang } from '../i18n';
import { createAppRouter } from '../routes';
import { safeRedirect } from '../pages/auth/LoginPage';
import { authStore } from './store';

const staff: Me = {
  id: 'u1',
  kind: 'staff',
  email: 'boss@afaq.test',
  fullName: 'عمرو',
  mustChangePassword: false,
  permissions: ['users.read', 'users.manage', 'roles.manage', 'audit.read'],
};
const session = (user: Me): Session => ({ accessToken: 'tok', expiresIn: 900, user });

type Handler = (url: string, init?: RequestInit) => Response | undefined;
let handler: Handler;
const calls: { url: string; init?: RequestInit }[] = [];

const renderAt = (path: string) => {
  const history = createMemoryHistory({ initialEntries: [path] });
  render(<App router={createAppRouter(history)} />);
  return history;
};

beforeEach(async () => {
  authStore.reset();
  calls.length = 0;
  await setLang('ar');
  handler = () => undefined;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, init });
      const custom = handler(url, init);
      if (custom) return custom;
      if (url.startsWith('/api/v1/auth/refresh')) {
        return Response.json({ error: { code: 'INVALID_REFRESH' } }, { status: 401 });
      }
      if (url.startsWith('/api/v1/admin/users'))
        return Response.json({ data: [], meta: { total: 0 } });
      if (url.startsWith('/api/v1/admin/roles')) return Response.json({ data: [] });
      if (url.startsWith('/api/v1/portal/applications')) return Response.json({ data: [] });
      if (url.startsWith('/api/v1/portal/profile')) {
        return Response.json({ data: { userId: 'u2', email: 's@x.com', fullName: 'سارة' } });
      }
      return Response.json({ data: { status: 'ok', checks: { db: 'up' } } });
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());

describe('المصادقة في الواجهة', () => {
  it('الزائر المجهول يُوجَّه من الإدارة إلى دخول الموظفين', async () => {
    renderAt('/admin/users');
    expect(await screen.findByRole('heading', { name: 'دخول الموظفين' })).toBeInTheDocument();
  });

  it('دخول موظف ناجح يفتح لوحة الإدارة بقائمة صلاحياته', async () => {
    handler = (url) =>
      url === '/api/v1/auth/staff/login' ? Response.json({ data: session(staff) }) : undefined;
    renderAt('/admin/login');
    await userEvent.type(await screen.findByLabelText(/البريد الإلكتروني/), 'boss@afaq.test');
    await userEvent.type(screen.getByLabelText(/كلمة المرور/), 'Strong-Pass-2027!');
    await userEvent.click(screen.getByRole('button', { name: 'تسجيل الدخول' }));
    expect(await screen.findByText('مرحباً عمرو، اختر قسماً من القائمة.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'سجل التدقيق' })).toBeInTheDocument();
    const login = calls.find((c) => c.url === '/api/v1/auth/staff/login');
    expect(JSON.parse(String(login?.init?.body))).toEqual({
      email: 'boss@afaq.test',
      password: 'Strong-Pass-2027!',
    });
  });

  it('خطأ الدخول يظهر مترجماً', async () => {
    handler = (url) =>
      url === '/api/v1/auth/student/login'
        ? Response.json(
            { error: { code: 'INVALID_CREDENTIALS', status: 401, message: 'x', requestId: 'r' } },
            { status: 401 },
          )
        : undefined;
    renderAt('/login');
    await userEvent.type(await screen.findByLabelText(/البريد الإلكتروني/), 's@x.com');
    await userEvent.type(screen.getByLabelText(/كلمة المرور/), 'wrong-password');
    await userEvent.click(screen.getByRole('button', { name: 'تسجيل الدخول' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('البريد أو كلمة المرور غير صحيحة');
  });

  it('كلمة المرور المؤقتة توجّه إلى صفحة التغيير', async () => {
    handler = (url) =>
      url.startsWith('/api/v1/auth/refresh')
        ? Response.json({ data: session({ ...staff, mustChangePassword: true }) })
        : undefined;
    renderAt('/admin');
    expect(
      await screen.findByText('يجب تغيير كلمة المرور المؤقتة قبل المتابعة.'),
    ).toBeInTheDocument();
  });

  it('الطالب لا يرى صفحات الإدارة', async () => {
    handler = (url) =>
      url.startsWith('/api/v1/auth/refresh')
        ? Response.json({ data: session({ ...staff, kind: 'student', permissions: [] }) })
        : undefined;
    renderAt('/admin/users');
    expect(await screen.findByText('لا تملك صلاحية الوصول إلى هذه الصفحة.')).toBeInTheDocument();
  });

  it('موظف بلا صلاحية audit.read لا يفتح السجل', async () => {
    handler = (url) =>
      url.startsWith('/api/v1/auth/refresh')
        ? Response.json({ data: session({ ...staff, permissions: ['users.read'] }) })
        : undefined;
    renderAt('/admin/audit');
    expect(await screen.findByText('لا تملك صلاحية الوصول إلى هذه الصفحة.')).toBeInTheDocument();
  });

  it('صفحة المستخدمين ترسل توكن الوصول', async () => {
    handler = (url) =>
      url.startsWith('/api/v1/auth/refresh') ? Response.json({ data: session(staff) }) : undefined;
    renderAt('/admin/users');
    expect(await screen.findByText('لا يوجد مستخدمون')).toBeInTheDocument();
    const req = calls.find((c) => c.url.startsWith('/api/v1/admin/users'));
    expect((req?.init?.headers as Record<string, string>).authorization).toBe('Bearer tok');
  });

  it('التسجيل يرسل البيانات ويفتح البوابة', async () => {
    handler = (url) =>
      url === '/api/v1/auth/student/register'
        ? Response.json(
            { data: session({ ...staff, kind: 'student', fullName: 'سارة', permissions: [] }) },
            { status: 201 },
          )
        : undefined;
    renderAt('/register');
    await userEvent.type(await screen.findByLabelText(/الاسم الكامل/), 'سارة');
    await userEvent.type(screen.getByLabelText(/البريد الإلكتروني/), 's@x.com');
    await userEvent.type(screen.getByLabelText(/^كلمة المرور/), 'Strong-Pass-2027!');
    await userEvent.click(screen.getByRole('button', { name: 'إنشاء الحساب' }));
    expect(await screen.findByText('مرحباً سارة')).toBeInTheDocument();
  });

  it('لا مخالفات axe في صفحة الدخول', async () => {
    renderAt('/login');
    await screen.findByRole('heading', { name: 'دخول الطلاب' });
    await waitFor(async () => {
      const result = await axe.run(document.body, {
        rules: { 'color-contrast': { enabled: false } },
      });
      expect(result.violations.map((v) => v.id)).toEqual([]);
    });
  });
});

describe('safeRedirect', () => {
  it('يقبل المسارات الداخلية فقط', () => {
    expect(safeRedirect('/admin/users', '/admin')).toBe('/admin/users');
    expect(safeRedirect('//evil.com', '/admin')).toBe('/admin');
    expect(safeRedirect('https://evil.com', '/admin')).toBe('/admin');
    expect(safeRedirect(undefined, '/portal')).toBe('/portal');
  });
});
