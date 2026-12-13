import { createMemoryHistory } from '@tanstack/react-router';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Me, Session, StudentDetail } from '@afaq/shared';
import { App } from '../../App';
import { authStore } from '../../auth/store';
import { setLang } from '../../i18n';
import { createAppRouter } from '../../routes';
import { publicResponse } from '../../test/publicApi';

const staff: Me = {
  id: 'u1',
  kind: 'staff',
  email: 'boss@afaq.test',
  fullName: 'عمرو',
  mustChangePassword: false,
  locale: 'ar',
  emailVerified: true,
  totpEnabled: true,
  mfaSetupRequired: false,
  permissions: ['users.read', 'users.manage', 'students.read', 'students.manage'],
};
const session = (user: Me): Session => ({ accessToken: 'tok', expiresIn: 900, user });

const STUDENT_ID = '11111111-1111-4111-8111-111111111111';
let studentStatus: 'active' | 'disabled' = 'active';
const studentDetail = (): StudentDetail => ({
  account: {
    status: studentStatus,
    emailVerified: true,
    invitePending: false,
    erasureRequestedAt: null,
    erasedAt: null,
  },
  profile: {
    userId: STUDENT_ID,
    email: 'sara@example.com',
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
    createdAt: '2026-12-01T10:00:00Z',
  },
  applications: [],
  documents: [],
});

const calls: { url: string; init?: RequestInit }[] = [];

const renderAt = (path: string) => {
  const history = createMemoryHistory({ initialEntries: [path] });
  render(<App router={createAppRouter(history)} />);
  return history;
};

beforeEach(async () => {
  authStore.reset();
  calls.length = 0;
  studentStatus = 'active';
  await setLang('ar');
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, init });
      const pub = publicResponse(url);
      if (pub) return pub;
      if (url.startsWith('/api/v1/auth/refresh')) return Response.json({ data: session(staff) });
      if (url.startsWith('/api/v1/admin/users'))
        return Response.json({
          data: [
            {
              id: 'u1',
              kind: 'staff',
              email: 'boss@afaq.test',
              fullName: 'عمرو',
              status: 'active',
              lastLoginAt: null,
              createdAt: '2026-12-01T10:00:00Z',
              roleIds: [],
            },
          ],
          meta: { total: 1 },
        });
      if (url === `/api/v1/admin/students/${STUDENT_ID}/status`) {
        studentStatus = JSON.parse(String(init?.body)).status;
        return new Response(null, { status: 204 });
      }
      if (url === `/api/v1/admin/students/${STUDENT_ID}`)
        return Response.json({ data: studentDetail() });
      if (url.startsWith('/api/v1/')) return Response.json({ data: [], meta: { total: 0 } });
      return Response.json({ data: { status: 'ok', checks: { db: 'up' } } });
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());

describe('قائمة الإدارة الجانبية على الجوال', () => {
  it('زر التبديل يفتح الدرج ويغلقه، والانتقال إلى صفحة يغلقه', async () => {
    renderAt('/admin/users');
    const toggle = await screen.findByRole('button', { name: 'فتح القائمة' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(toggle).toHaveAttribute('aria-controls', 'admin-sidenav');

    await userEvent.click(toggle);
    const close = screen.getByRole('button', { name: 'إغلاق القائمة' });
    expect(close).toHaveAttribute('aria-expanded', 'true');

    // إغلاق بالزر نفسه (X)
    await userEvent.click(close);
    expect(screen.getByRole('button', { name: 'فتح القائمة' })).toHaveAttribute(
      'aria-expanded',
      'false',
    );

    // فتح ثم اختيار صفحة من القائمة يغلق الدرج
    await userEvent.click(screen.getByRole('button', { name: 'فتح القائمة' }));
    const nav = screen.getByRole('navigation', { name: 'لوحة الإدارة' });
    await userEvent.click(within(nav).getByRole('link', { name: 'الطلاب' }));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'فتح القائمة' })).toHaveAttribute(
        'aria-expanded',
        'false',
      ),
    );
  });

  it('الرأس يعرض أيقونات اللغة والوضع وقائمة الحساب بدل الأزرار النصية', async () => {
    renderAt('/admin/users');
    await screen.findByRole('button', { name: 'فتح القائمة' });
    expect(screen.getByRole('button', { name: 'التبديل إلى الإنجليزية' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'تبديل الوضع الفاتح والداكن' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'قائمة الحساب: عمرو' }));
    expect(await screen.findByRole('menuitem', { name: 'تسجيل الخروج' })).toBeInTheDocument();
  });

  it('صفحة دخول الموظفين بلا قائمة جانبية', async () => {
    authStore.reset();
    renderAt('/admin/login');
    await screen.findByRole('heading', { name: 'دخول الموظفين' });
    expect(screen.queryByRole('button', { name: 'فتح القائمة' })).not.toBeInTheDocument();
  });
});

describe('فصل الموظفين عن الطلاب', () => {
  it('شاشة الموظفين لا تعرض الطلاب ولا مرشّح النوع', async () => {
    renderAt('/admin/users');
    expect(await screen.findByRole('heading', { name: 'الموظفون' })).toBeInTheDocument();
    await screen.findByText('boss@afaq.test');
    expect(screen.queryByRole('radiogroup')).not.toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'النوع' })).not.toBeInTheDocument();
    const req = calls.find((c) => c.url.startsWith('/api/v1/admin/users'));
    expect(req?.url).not.toContain('kind=');
  });

  it('تعطيل حساب الطالب من صفحته بعد التأكيد', async () => {
    renderAt(`/admin/students/${STUDENT_ID}`);
    await userEvent.click(await screen.findByRole('button', { name: 'تعطيل الحساب' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'تعطيل' }));
    await waitFor(() =>
      expect(calls.some((c) => c.url.endsWith(`/students/${STUDENT_ID}/status`))).toBe(true),
    );
    const patch = calls.find((c) => c.url.endsWith('/status'));
    expect(patch?.init?.method).toBe('PATCH');
    expect(JSON.parse(String(patch?.init?.body))).toEqual({ status: 'disabled' });
    expect(await screen.findByRole('button', { name: 'تفعيل الحساب' })).toBeInTheDocument();
  });
});
