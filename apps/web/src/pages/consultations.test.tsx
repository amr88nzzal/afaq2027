import { createMemoryHistory } from '@tanstack/react-router';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { InquiryDetail, InquiryRow, Me, MeetingRow, Permission } from '@afaq/shared';
import { App } from '../App';
import { authStore } from '../auth/store';
import { setLang } from '../i18n';
import { createAppRouter } from '../routes';
import { publicResponse } from '../test/publicApi';

const INQ_ID = '44444444-4444-4444-8444-444444444444';
const MEET_ID = '55555555-5555-4555-8555-555555555555';
const day = (offsetDays: number, hour: number) => {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  d.setHours(hour, 0, 0, 0);
  return d.toISOString();
};
const slots = [day(2, 10), day(2, 11), day(3, 9)].map((startsAt) => ({
  startsAt,
  endsAt: new Date(new Date(startsAt).getTime() + 30 * 60_000).toISOString(),
}));

const staff = (permissions: Permission[]): Me => ({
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
const student: Me = { ...staff([]), id: 's1', kind: 'student', fullName: 'سارة' };

const meeting: MeetingRow = {
  id: MEET_ID,
  counselorId: 'c1',
  counselorName: 'المستشار',
  studentId: 's1',
  inquiryId: null,
  attendeeName: 'سارة',
  startsAt: day(1, 10),
  endsAt: day(1, 11),
  meetingUrl: 'https://meet.google.com/abc',
  topic: 'اختيار الجامعة',
  status: 'scheduled',
  cancelReason: null,
  bookedBy: 'student',
  createdAt: day(-1, 10),
};
const row: InquiryRow = {
  id: INQ_ID,
  reference: 'INQ-2026-00003',
  fullName: 'خالد',
  email: 'khaled@example.test',
  phone: '+966500000000',
  residenceCountry: 'SA',
  destination: 'GB',
  studyLevel: 'master',
  source: 'booking',
  status: 'new',
  closeReason: null,
  assignedTo: null,
  assignedName: null,
  studentId: null,
  nextMeetingAt: day(1, 10),
  createdAt: day(-1, 10),
  updatedAt: day(-1, 10),
};
const detail: InquiryDetail = {
  ...row,
  message: 'أرغب في الماجستير',
  locale: 'ar',
  timezone: 'Asia/Riyadh',
  notes: [
    {
      id: 'n1',
      authorId: null,
      authorName: 'خالد',
      body: 'سؤال عن المنح',
      createdAt: day(-1, 11),
    },
  ],
  meetings: [{ ...meeting, studentId: null, inquiryId: INQ_ID, attendeeName: 'خالد' }],
  existingStudentId: null,
};

let user: Me | null;
const calls: { url: string; method: string; body?: unknown }[] = [];
const renderAt = (path: string) => {
  const history = createMemoryHistory({ initialEntries: [path] });
  render(<App router={createAppRouter(history)} />);
  return history;
};
const noAxeViolations = () =>
  waitFor(async () => {
    const result = await axe.run(document.body, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(result.violations.map((v) => v.id)).toEqual([]);
  });

beforeEach(async () => {
  authStore.reset();
  calls.length = 0;
  user = null;
  await setLang('ar');
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      calls.push({ url, method, body: init?.body ? JSON.parse(String(init.body)) : undefined });
      const pub = publicResponse(url);
      if (pub) return pub;
      if (url.startsWith('/api/v1/auth/refresh')) {
        return user
          ? Response.json({ data: { accessToken: 'tok', expiresIn: 900, user } })
          : new Response(null, { status: 401 });
      }
      if (url === '/api/v1/public/inquiries/form-token') {
        return Response.json({ data: { token: '1700000000000.sig' } });
      }
      if (url.includes('/slots')) return Response.json({ data: slots });
      if (url === '/api/v1/public/inquiries' && method === 'POST') {
        return Response.json({ data: { received: true, meeting: slots[1] } }, { status: 201 });
      }
      if (url === '/api/v1/portal/meetings') {
        return method === 'POST'
          ? Response.json({ data: meeting }, { status: 201 })
          : Response.json({ data: [meeting] });
      }
      if (url.endsWith('/cancel') || url.endsWith('/convert') || method === 'PATCH') {
        return url.endsWith('/convert')
          ? Response.json({ data: { studentId: 's9', invited: true } })
          : new Response(null, { status: 204 });
      }
      if (url === `/api/v1/admin/inquiries/${INQ_ID}`) return Response.json({ data: detail });
      if (url.startsWith('/api/v1/admin/inquiries')) {
        return Response.json({
          data: [row],
          meta: { total: 1, counts: { new: 1, contacted: 4 }, page: 1, pageSize: 25 },
        });
      }
      if (url === '/api/v1/admin/applications/assignees') {
        return Response.json({ data: [{ id: 'c1', fullName: 'المستشار' }] });
      }
      if (url.startsWith('/api/v1/admin/meetings/availability')) {
        return method === 'PUT'
          ? Response.json({ data: { counselorId: 'c1', timezone: 'UTC', rules: [] } })
          : Response.json({ data: { counselorId: 'c1', timezone: 'UTC', rules: [] } });
      }
      if (url.startsWith('/api/v1/admin/meetings/time-off')) return Response.json({ data: [] });
      return Response.json({ data: { status: 'ok', checks: { db: 'up' } } });
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());

describe('صفحة الحجز العامة', () => {
  it('تشترط الموافقة، ثم ترسل الموعد والمنطقة ورمز النموذج', async () => {
    renderAt('/consultation');
    expect(await screen.findByRole('heading', { name: 'احجز استشارة مجانية' })).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText(/^الاسم الكامل/), 'خالد');
    await userEvent.type(screen.getByLabelText(/^البريد الإلكتروني/), 'khaled@example.test');
    const times = await screen.findByRole('radiogroup', { name: 'موعد الاستشارة (اختياري)' });
    const radios = within(times).getAllByRole('radio');
    expect(radios).toHaveLength(2);
    await userEvent.click(radios[1]!);
    expect(screen.getByText(/^الموعد المختار:/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'تأكيد الحجز' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('يلزم الموافقة');
    await userEvent.click(screen.getByRole('checkbox', { name: /أوافق على معالجة بياناتي/ }));
    await userEvent.click(screen.getByRole('button', { name: 'تأكيد الحجز' }));
    expect(await screen.findByText(/تأكّد موعدك/)).toBeInTheDocument();
    const post = calls.find((c) => c.url === '/api/v1/public/inquiries');
    expect(post?.body).toMatchObject({
      fullName: 'خالد',
      email: 'khaled@example.test',
      slot: slots[1]!.startsAt,
      acceptPrivacy: true,
      website: '',
      formToken: '1700000000000.sig',
      locale: 'ar',
    });
    expect(typeof (post?.body as { timezone: string }).timezone).toBe('string');
  });

  it('بلا مخالفات axe، وحقل الفخ خارج شجرة الوصول', async () => {
    renderAt('/consultation');
    await screen.findByRole('radiogroup');
    expect(screen.queryByRole('textbox', { name: /اترك هذا الحقل/ })).not.toBeInTheDocument();
    await noAxeViolations();
  });
});

describe('الاستفسارات في الإدارة', () => {
  it('القائمة بتبويبات الحالات والتصفية', async () => {
    user = staff(['inquiries.read', 'inquiries.manage']);
    renderAt('/admin/inquiries');
    expect(await screen.findByRole('link', { name: 'INQ-2026-00003' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'الكل (5)' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('tab', { name: 'تم التواصل (4)' }));
    await waitFor(() => expect(calls.some((c) => c.url.includes('status=contacted'))).toBe(true));
    await userEvent.click(screen.getByRole('radio', { name: 'غير مسندة' }));
    await waitFor(() => expect(calls.some((c) => c.url.includes('assigned=none'))).toBe(true));
    expect(screen.getByRole('link', { name: 'الاستفسارات' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  it('التفاصيل: رسالة الزائر والملاحظات، والتحويل بعد التأكيد', async () => {
    user = staff(['inquiries.read', 'inquiries.manage', 'students.manage', 'students.read']);
    renderAt(`/admin/inquiries/${INQ_ID}`);
    expect(await screen.findByText('أرغب في الماجستير')).toBeInTheDocument();
    expect(screen.getByText('سؤال عن المنح')).toBeInTheDocument();
    expect(screen.getByText('من الزائر')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'تحويل إلى طالب' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'تحويل إلى طالب' }));
    await waitFor(() =>
      expect(calls.some((c) => c.url.endsWith('/convert') && c.method === 'POST')).toBe(true),
    );
  });

  it('المشاهد يقرأ بلا أدوات متابعة ولا تحويل، بلا مخالفات axe', async () => {
    user = staff(['inquiries.read']);
    renderAt(`/admin/inquiries/${INQ_ID}`);
    expect(await screen.findByRole('heading', { name: 'خالد' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'تحويل إلى طالب' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'حفظ' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'جدولة اجتماع' })).not.toBeInTheDocument();
    await noAxeViolations();
  });

  it('من لا يملك inquiries.read ممنوع ولا يرى الرابط', async () => {
    user = staff(['universities.read']);
    renderAt('/admin/inquiries');
    expect(await screen.findByText('لا تملك صلاحية الوصول إلى هذه الصفحة.')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'الاستفسارات' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'الاجتماعات' })).not.toBeInTheDocument();
  });
});

describe('الأوقات المتاحة', () => {
  it('الفترة المضافة في اليوم التالي بلا تداخل، والحفظ يرسل المنطقة والفترات', async () => {
    user = staff(['meetings.manage']);
    renderAt('/admin/meetings/availability');
    expect(await screen.findByText(/لم تضف أوقاتاً بعد/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'إضافة فترة' }));
    await userEvent.click(screen.getByRole('button', { name: 'إضافة فترة' }));
    // الفترة الثانية تأتي في اليوم التالي بالأوقات نفسها فلا تتداخل
    expect(screen.queryByText('فترات متداخلة في اليوم نفسه')).not.toBeInTheDocument();
    const days = screen.getAllByRole('combobox', { name: 'اليوم' });
    expect(days.map((d) => (d as HTMLInputElement).value)).toEqual(['الأحد', 'الاثنين']);
    await userEvent.click(screen.getAllByRole('button', { name: 'حذف الفترة' })[1]!);
    await userEvent.click(screen.getByRole('button', { name: 'حفظ الأوقات' }));
    await waitFor(() => {
      const put = calls.find((c) => c.method === 'PUT');
      expect(put?.body).toEqual({
        counselorId: 'c1',
        timezone: 'UTC',
        rules: [{ weekday: 0, startTime: '09:00', endTime: '17:00' }],
      });
    });
  });
});

describe('استشاراتي في البوابة', () => {
  it('تعرض الموعد برابط الاجتماع، والإلغاء بعد التأكيد', async () => {
    user = student;
    renderAt('/portal/meetings');
    expect(await screen.findByText('مع المستشار')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'دخول الاجتماع' })).toHaveAttribute(
      'href',
      'https://meet.google.com/abc',
    );
    await userEvent.click(screen.getByRole('button', { name: 'إلغاء الموعد' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'إلغاء الموعد' }));
    await waitFor(() =>
      expect(calls.some((c) => c.url === `/api/v1/portal/meetings/${MEET_ID}/cancel`)).toBe(true),
    );
  });

  it('الحجز: اختيار وقت ثم تأكيد، بلا مخالفات axe', async () => {
    user = student;
    renderAt('/portal/meetings');
    await screen.findByText('مع المستشار');
    await noAxeViolations();
    await userEvent.click(await screen.findByRole('button', { name: 'حجز استشارة' }));
    const dialog = await screen.findByRole('dialog');
    const confirm = within(dialog).getByRole('button', { name: 'تأكيد الحجز' });
    expect(confirm).toBeDisabled();
    await userEvent.click((await within(dialog).findAllByRole('radio'))[0]!);
    await userEvent.click(confirm);
    await waitFor(() => {
      const post = calls.find((c) => c.url === '/api/v1/portal/meetings' && c.method === 'POST');
      expect(post?.body).toMatchObject({ startsAt: slots[0]!.startsAt, topic: null });
    });
  });
});
