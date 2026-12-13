import { createMemoryHistory } from '@tanstack/react-router';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Me, Permission, Session, StudentDetail } from '@afaq/shared';
import { App } from '../App';
import { authStore } from '../auth/store';
import { setLang } from '../i18n';
import { createAppRouter } from '../routes';
import { publicResponse } from '../test/publicApi';

const STUDENT_ID = '11111111-1111-4111-8111-111111111111';

const staff = (permissions: Permission[]): Me => ({
  id: 'u1',
  kind: 'staff',
  email: 'boss@afaq.test',
  fullName: 'عمرو',
  mustChangePassword: false,
  locale: 'ar',
  emailVerified: true,
  totpEnabled: true,
  mfaSetupRequired: false,
  permissions,
});
const student: Me = {
  id: STUDENT_ID,
  kind: 'student',
  email: 'sara@example.com',
  fullName: 'سارة',
  mustChangePassword: false,
  locale: 'ar',
  emailVerified: true,
  totpEnabled: false,
  mfaSetupRequired: false,
  permissions: [],
};
const session = (user: Me): Session => ({ accessToken: 'tok', expiresIn: 900, user });

let user: Me;
let requestedAt: string | null;
let erasedAt: string | null;
const calls: { url: string; init?: RequestInit }[] = [];

const detail = (): StudentDetail => ({
  account: {
    status: erasedAt ? 'disabled' : 'active',
    emailVerified: true,
    invitePending: false,
    erasureRequestedAt: erasedAt ? null : requestedAt,
    erasedAt,
  },
  profile: {
    userId: STUDENT_ID,
    email: erasedAt ? `erased-${STUDENT_ID}@erased.invalid` : 'sara@example.com',
    fullName: erasedAt ? '—' : 'سارة',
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

const renderAt = (path: string) => {
  const history = createMemoryHistory({ initialEntries: [path] });
  render(<App router={createAppRouter(history)} />);
};

beforeEach(async () => {
  authStore.reset();
  calls.length = 0;
  requestedAt = null;
  erasedAt = null;
  await setLang('ar');
  URL.createObjectURL = vi.fn(() => 'blob:x');
  URL.revokeObjectURL = vi.fn();
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, init });
      const pub = publicResponse(url);
      if (pub) return pub;
      const method = init?.method ?? 'GET';
      if (url.startsWith('/api/v1/auth/refresh')) return Response.json({ data: session(user) });
      if (url === `/api/v1/admin/students/${STUDENT_ID}`) return Response.json({ data: detail() });
      if (url === `/api/v1/admin/students/${STUDENT_ID}/erase`) {
        erasedAt = '2026-12-13T10:00:00Z';
        return Response.json({ data: { documentsDeleted: 2, filesFailed: 0 } });
      }
      if (url.endsWith('/export'))
        return new Response('{"data":{}}', { headers: { 'content-type': 'application/json' } });
      if (url === '/api/v1/portal/privacy/erasure-request') {
        if (method === 'DELETE') {
          requestedAt = null;
          return new Response(null, { status: 204 });
        }
        const { password } = JSON.parse(String(init?.body));
        if (password !== 'right-password')
          return Response.json(
            {
              error: {
                code: 'INVALID_PASSWORD',
                status: 400,
                message: 'x',
                requestId: 'r',
              },
            },
            { status: 400 },
          );
        requestedAt = '2026-12-12T09:00:00Z';
        return Response.json({ data: { erasureRequestedAt: requestedAt } });
      }
      if (url === '/api/v1/portal/privacy')
        return Response.json({ data: { erasureRequestedAt: requestedAt } });
      if (url.startsWith('/api/v1/account/telegram'))
        return Response.json({ data: { available: false, linked: false } });
      if (url.startsWith('/api/v1/')) return Response.json({ data: [], meta: { total: 0 } });
      return Response.json({ data: { status: 'ok', checks: { db: 'up' } } });
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());

describe('بيانات الطالب في لوحة الإدارة', () => {
  it('المسح يتطلب كتابة البريد، ثم تظهر الصفحة ممسوحة', async () => {
    user = staff(['students.read', 'students.manage', 'students.erase']);
    requestedAt = '2026-12-12T09:00:00Z';
    renderAt(`/admin/students/${STUDENT_ID}`);
    expect(await screen.findByText(/طلب الطالب حذف بياناته/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'مسح البيانات نهائياً' }));
    const dialog = await screen.findByRole('dialog', { name: 'مسح بيانات الطالب نهائياً' });
    const confirm = within(dialog).getByRole('button', { name: 'مسح البيانات نهائياً' });
    expect(confirm).toBeDisabled();
    await userEvent.type(within(dialog).getByLabelText(/بريد الطالب/), 'SARA@example.com');
    expect(confirm).toBeEnabled();
    await userEvent.click(confirm);
    await waitFor(() => expect(calls.some((c) => c.url.endsWith('/erase'))).toBe(true));
    const post = calls.find((c) => c.url.endsWith('/erase'));
    expect(post?.init?.method).toBe('POST');
    expect(JSON.parse(String(post?.init?.body))).toEqual({ confirmEmail: 'SARA@example.com' });
    expect(await screen.findByRole('heading', { name: 'طالب محذوف' })).toBeInTheDocument();
    expect(screen.getByText(/مُسحت البيانات الشخصية لهذا الطالب/)).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'مسح البيانات نهائياً' })).not.toBeInTheDocument(),
    );
    expect(screen.queryByRole('button', { name: 'تنزيل بياناته' })).not.toBeInTheDocument();
  });

  it('بلا students.erase: تنزيل البيانات فقط', async () => {
    user = staff(['students.read']);
    renderAt(`/admin/students/${STUDENT_ID}`);
    await userEvent.click(await screen.findByRole('button', { name: 'تنزيل بياناته' }));
    await waitFor(() =>
      expect(calls.some((c) => c.url === `/api/v1/admin/students/${STUDENT_ID}/export`)).toBe(true),
    );
    expect(screen.queryByRole('button', { name: 'مسح البيانات نهائياً' })).not.toBeInTheDocument();
  });

  it('مرشّح طلبات الحذف في قائمة الطلاب', async () => {
    user = staff(['students.read']);
    renderAt('/admin/students');
    await userEvent.click(await screen.findByRole('radio', { name: 'طلبات الحذف' }));
    await waitFor(() =>
      expect(
        calls.some(
          (c) => c.url.includes('/admin/students?') && c.url.includes('erasure=requested'),
        ),
      ).toBe(true),
    );
  });
});

describe('بياناتي في حساب الطالب', () => {
  it('ينزّل نسخة البيانات ويطلب الحذف بكلمة المرور ثم يسحب الطلب', async () => {
    user = student;
    renderAt('/portal/account');
    await userEvent.click(await screen.findByRole('button', { name: 'تنزيل بياناتي' }));
    await waitFor(() =>
      expect(calls.some((c) => c.url === '/api/v1/portal/privacy/export')).toBe(true),
    );

    await userEvent.click(screen.getByRole('button', { name: 'طلب حذف بياناتي' }));
    const dialog = await screen.findByRole('dialog', { name: 'حذف بياناتي' });
    await userEvent.type(within(dialog).getByLabelText(/كلمة المرور الحالية/), 'wrong');
    await userEvent.click(within(dialog).getByRole('button', { name: 'إرسال الطلب' }));
    expect(await screen.findByText('كلمة المرور غير صحيحة')).toBeInTheDocument();

    const input = within(dialog).getByLabelText(/كلمة المرور الحالية/);
    await userEvent.clear(input);
    await userEvent.type(input, 'right-password');
    await userEvent.click(within(dialog).getByRole('button', { name: 'إرسال الطلب' }));
    expect(await screen.findByText(/طلبت حذف بياناتك/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'طلب حذف بياناتي' })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'سحب الطلب' }));
    expect(await screen.findByRole('button', { name: 'طلب حذف بياناتي' })).toBeInTheDocument();
  });

  it('حساب الموظف لا يعرض قسم بياناتي', async () => {
    user = staff(['students.read']);
    renderAt('/admin/security');
    await screen.findByRole('heading', { name: 'حسابي' });
    expect(screen.queryByRole('heading', { name: 'بياناتي وخصوصيتي' })).not.toBeInTheDocument();
  });
});
