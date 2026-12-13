import { createMemoryHistory } from '@tanstack/react-router';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApplicationDetail, Me, Permission } from '@afaq/shared';
import { App } from '../../../App';
import { authStore } from '../../../auth/store';
import { setLang } from '../../../i18n';
import { createAppRouter } from '../../../routes';

const APP_ID = '33333333-3333-4333-8333-333333333333';
const me = (permissions: Permission[]): Me => ({
  id: 'c1',
  kind: 'staff',
  email: 'counselor@afaq.test',
  fullName: 'المستشار',
  mustChangePassword: false,
  locale: 'ar',
  emailVerified: true,
  totpEnabled: false,
  mfaSetupRequired: false,
  permissions,
});
const detail: ApplicationDetail = {
  id: APP_ID,
  reference: 'AFQ-2026-00007',
  studentId: 's1',
  studentName: 'سارة أحمد',
  studentEmail: 'sara@afaq.test',
  programId: 'p1',
  programNameAr: 'ماجستير إدارة الأعمال',
  programNameEn: 'MBA',
  programLevel: 'master',
  universityNameAr: 'جامعة ليدز',
  universityNameEn: 'University of Leeds',
  countryCode: 'GB',
  status: 'submitted',
  intakeYear: 2027,
  intakeMonth: 9,
  counselorId: null,
  counselorName: null,
  submittedAt: '2026-12-11T00:00:00Z',
  createdAt: '2026-12-10T00:00:00Z',
  updatedAt: '2026-12-11T00:00:00Z',
  statement: 'أرغب في الدراسة',
  events: [],
  messages: [
    {
      id: 'm1',
      authorId: 'c1',
      authorName: 'المستشار',
      authorKind: 'staff',
      body: 'ملاحظة سرية',
      internal: true,
      createdAt: '2026-12-11T00:00:00Z',
    },
  ],
  documents: [],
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
  user = me(['applications.read', 'applications.manage', 'students.read']);
  await setLang('ar');
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      calls.push({ url, method, body: init?.body ? JSON.parse(String(init.body)) : undefined });
      if (url.startsWith('/api/v1/auth/refresh')) {
        return Response.json({ data: { accessToken: 'tok', expiresIn: 900, user } });
      }
      if (url === '/api/v1/admin/applications/assignees') {
        return Response.json({ data: [{ id: 'c1', fullName: 'المستشار' }] });
      }
      if (url.startsWith(`/api/v1/admin/applications/${APP_ID}/`)) {
        return new Response(null, { status: 204 });
      }
      if (url === `/api/v1/admin/applications/${APP_ID}`) return Response.json({ data: detail });
      if (url.startsWith('/api/v1/admin/applications')) {
        return Response.json({
          data: [detail],
          meta: { total: 1, counts: { submitted: 1, under_review: 2 }, page: 1, pageSize: 25 },
        });
      }
      return Response.json({ data: { status: 'ok', checks: { db: 'up' } } });
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());

describe('إدارة الطلبات', () => {
  it('القائمة: تبويبات الحالات بأعدادها، والتصفية ترسل معاملات الخادم', async () => {
    renderAt('/admin/applications');
    expect(await screen.findByRole('link', { name: 'AFQ-2026-00007' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'الكل (3)' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('tab', { name: 'قيد المراجعة (2)' }));
    await waitFor(() =>
      expect(calls.some((c) => c.url.includes('status=under_review'))).toBe(true),
    );
    await userEvent.click(screen.getByRole('radio', { name: 'المسندة إليّ' }));
    await waitFor(() => expect(calls.some((c) => c.url.includes('counselor=me'))).toBe(true));
    expect(screen.getByRole('link', { name: 'طلبات القبول' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  it('التفاصيل: الانتقالات المسموحة فقط، وتغيير الحالة يرسل الملاحظة', async () => {
    renderAt(`/admin/applications/${APP_ID}`);
    expect(await screen.findByText('ملاحظة سرية')).toBeInTheDocument();
    expect(screen.getByText('داخلية')).toBeInTheDocument();
    await userEvent.click(
      screen.getAllByLabelText(/^الحالة الجديدة/).find((e) => e.tagName === 'INPUT')!,
    );
    const texts = [...document.querySelectorAll('[role=option]')].map((o) => o.textContent);
    expect(texts).toEqual(
      expect.arrayContaining(['قيد المراجعة', 'مطلوب استكمال', 'مرفوض', 'مسحوب']),
    );
    expect(texts).not.toContain('مسجَّل');
    await userEvent.click(
      screen.getByText('قيد المراجعة', { selector: '[role=option] *, [role=option]' }),
    );
    await userEvent.type(screen.getByLabelText(/ملاحظة تظهر للطالب/), 'نراجع ملفك');
    await userEvent.click(screen.getByRole('button', { name: 'تطبيق' }));
    await waitFor(() => {
      const post = calls.find((c) => c.url.endsWith('/status'));
      expect(post?.body).toEqual({ status: 'under_review', note: 'نراجع ملفك' });
    });
  });

  it('المشاهد يقرأ بلا أدوات تعديل، بلا مخالفات axe', async () => {
    user = me(['applications.read']);
    renderAt(`/admin/applications/${APP_ID}`);
    expect(
      await screen.findByRole('heading', { name: 'ماجستير إدارة الأعمال' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'تطبيق' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'إرسال' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'رفع' })).not.toBeInTheDocument();
    // اسم الطالب نص لا رابط حين لا يملك students.read
    expect(screen.queryByRole('link', { name: 'سارة أحمد' })).not.toBeInTheDocument();
    await waitFor(async () => {
      const result = await axe.run(document.body, {
        rules: { 'color-contrast': { enabled: false } },
      });
      expect(result.violations.map((v) => v.id)).toEqual([]);
    });
  });

  it('من لا يملك applications.read ممنوع، والقائمة الجانبية لا تعرض الطلبات', async () => {
    user = me(['universities.read']);
    renderAt('/admin/applications');
    expect(await screen.findByText('لا تملك صلاحية الوصول إلى هذه الصفحة.')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'طلبات القبول' })).not.toBeInTheDocument();
  });
});
